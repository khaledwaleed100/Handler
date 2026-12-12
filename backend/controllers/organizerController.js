import Player from '../models/Player.js';
import RatingHistory from '../models/RatingHistory.js';
import { LEVEL_OVERALL } from '../services/ratingService.js';
import { playerReport } from '../services/reportService.js';
import User from '../models/User.js';
import Match from '../models/Match.js';
import Feedback from '../models/Feedback.js';
import PeerRating from '../models/PeerRating.js';
import Preference from '../models/Preference.js';
import Poll from '../models/Poll.js';
import { getSettings, newInviteCode } from '../models/Settings.js';
import { httpError } from '../utils/httpError.js';
import * as v from '../utils/validate.js';
import { matchView, organizerPlayer } from '../services/views.js';
import { recomputeStandings } from '../services/standingsService.js';
import { finalizeDueMatches } from '../services/matchService.js';
import { runDueJobs } from '../services/schedulerService.js';
import { recentReplies } from '../services/activityService.js';
import { PERIODS, leaders } from '../services/leadersService.js';
import { markSeen } from './matchController.js';
import { notifyPlayers, notifyUsers, publicKey } from '../services/pushService.js';
import { emailConfigured, emailMethod, sendTestEmail } from '../services/emailService.js';
import { weeklySummary } from '../services/summaryService.js';
import { weekOf } from '../services/ratingService.js';

const settingsView = (s) => ({
    groupName: s.groupName,
    inviteCode: s.inviteCode,
    lateGraceMinutes: s.lateGraceMinutes,
    defaultCapacity: s.defaultCapacity,
    ratingWindowHours: s.ratingWindowHours,
    autoReminders: s.autoReminders !== false
});

// @route GET /api/settings  — group basics every member needs (no invite code)
export const publicSettings = async (req, res) => {
    const s = await getSettings();
    res.json({ groupName: s.groupName, lateGraceMinutes: s.lateGraceMinutes });
};

const DAY = 24 * 3600 * 1000;
const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) : null);

/**
 * How the group uses the app. Counts only, nothing about what anyone answered.
 */
const usageStats = async (players, users) => {
    const now = Date.now();
    const ids = players.map(p => String(p._id));
    const userList = [...users.values()];
    const [recent, rated, polls] = await Promise.all([
        Match.find({ status: { $ne: 'cancelled' } }).sort({ kickoff: -1 }).limit(5).select('rsvps seenBy').lean(),
        Match.find({ status: 'completed', 'ratingAssignments.0': { $exists: true } }).sort({ kickoff: -1 }).limit(5).select('ratingAssignments').lean(),
        Poll.find().sort({ createdAt: -1 }).limit(3).select('votes').lean()
    ]);

    const members = ids.length;
    const avg = (list) => (list.length ? Math.round(list.reduce((s, x) => s + x, 0) / list.length) : null);
    const repliesByPlayer = new Map(ids.map(id => [id, 0]));
    for (const m of recent) for (const r of m.rsvps) if (repliesByPlayer.has(String(r.player))) repliesByPlayer.set(String(r.player), repliesByPlayer.get(String(r.player)) + 1);

    return {
        stats: {
            members,
            active7: userList.filter(u => u.lastActiveAt && now - u.lastActiveAt < 7 * DAY).length,
            active30: userList.filter(u => u.lastActiveAt && now - u.lastActiveAt < 30 * DAY).length,
            pushOn: userList.filter(u => u.pushSubscriptions?.length).length,
            emailOn: userList.filter(u => u.preferences?.emailNotifications !== false).length,
            // Whether the server can send at all (missing settings explain a zero).
            pushSetup: publicKey() !== null,
            emailSetup: emailConfigured(),
            google: userList.filter(u => u.googleId).length,
            replyRate: avg(recent.map(m => pct(m.rsvps.length, members))),
            seenRate: avg(recent.map(m => pct((m.seenBy || []).length, members))),
            ratingRate: avg(rated.map(m => pct(m.ratingAssignments.filter(a => a.done).length, m.ratingAssignments.length))),
            // People who voted, not votes cast (Team of the Week gives each person several picks).
            pollTurnout: avg(polls.map(p => pct(new Set(p.votes.map(x => String(x.userId))).size, members))),
            matchesCounted: recent.length
        },
        repliesByPlayer,
        recentCount: recent.length
    };
};

/** The Organizer hub: one number per tile, and what needs the organizer now. */
const hubCounts = async () => {
    const now = new Date();
    const [replies, members, disputes, feedback, missingResults, votes] = await Promise.all([
        recentReplies(),
        Player.countDocuments(),
        Match.countDocuments({ 'attendance.dispute.state': 'pending' }),
        Feedback.countDocuments(),
        Match.countDocuments({ status: 'upcoming', kickoff: { $lte: now } }),
        Poll.find({ isActive: true }).select('type votes').lean()
    ]);
    return {
        counts: { replies: replies.length, members, disputes, feedback, missingResults, votes: votes.length },
        latestReplyAt: replies[0]?.at ?? null,
        votes: votes.map(v => ({ type: v.type, voters: new Set(v.votes.map(x => String(x.userId))).size }))
    };
};

// @route GET /api/organizer/overview?part=hub|today|players|group|inbox
// Each tab of the Organizer page asks only for its own part; with no part, everything comes back.
export const overview = async (req, res) => {
    const part = req.query.part;
    if (part && !['hub', 'today', 'players', 'group', 'inbox'].includes(part)) throw httpError(400, 'Invalid part');
    if (part === 'hub') return res.json(await hubCounts());
    const want = (k) => !part || part === k;
    const needPlayers = want('players') || want('group');
    const [settings, players, names, feedback, disputeMatches, disputeCount] = await Promise.all([
        want('group') ? getSettings() : null,
        needPlayers ? Player.find() : [],
        Player.find().select('name').lean(),
        want('inbox') ? Feedback.find().sort({ createdAt: -1 }).limit(300).populate('userId', 'name').lean() : [],
        want('inbox') ? Match.find({ 'attendance.dispute.state': 'pending' }).select('place kickoff attendance').lean() : [],
        Match.countDocuments({ 'attendance.dispute.state': 'pending' })
    ]);
    const users = needPlayers
        ? new Map((await User.find({ _id: { $in: players.map(p => p.user) } }).select('+pushSubscriptions +googleId')).map(u => [String(u._id), u]))
        : new Map();
    const usage = needPlayers ? await usageStats(players, users) : null;
    const favorites = new Set((req.user.favoritePlayers || []).map(String));
    const out = {
        // Every part: names for the lists, and how many requests wait in the inbox (for its tab).
        names: Object.fromEntries(names.map(p => [String(p._id), p.name])),
        counts: { disputes: disputeCount }
    };

    if (want('today')) out.replies = await recentReplies();
    if (want('group')) Object.assign(out, { settings: settingsView(settings), stats: usage.stats });
    if (want('players')) {
        const lastActive = (p) => new Date(users.get(String(p.user))?.lastActiveAt || 0).getTime();
        // Most recently active first.
        out.members = [...players].sort((a, b) => lastActive(b) - lastActive(a) || a.name.localeCompare(b.name)).map(p => {
            const u = users.get(String(p.user));
            return {
                ...organizerPlayer(p, u),
                favorite: favorites.has(String(p._id)),
                usage: {
                    lastActiveAt: u?.lastActiveAt || null,
                    push: !!u?.pushSubscriptions?.length,
                    email: u?.preferences?.emailNotifications !== false,
                    google: !!u?.googleId,
                    replies: usage.repliesByPlayer.get(String(p._id)) || 0,
                    outOf: usage.recentCount
                }
            };
        });
    }
    if (want('inbox')) {
        out.disputes = disputeMatches.flatMap(m => m.attendance
            .filter(a => a.dispute?.state === 'pending')
            .map(a => ({ matchId: String(m._id), place: m.place, kickoff: m.kickoff, playerId: String(a.player), state: a.state, minutesLate: a.minutesLate, note: a.dispute.note })));
        out.feedback = feedback.map(f => ({ _id: String(f._id), name: f.userId?.name || 'Former player', message: f.message, at: f.createdAt }));
    }
    res.json(out);
};

// @route PUT /api/organizer/settings
export const updateSettings = async (req, res) => {
    const b = req.body || {};
    const s = await getSettings();
    const groupName = v.str(b.groupName, { min: 2, max: 40, field: 'Group name' });
    if (groupName) s.groupName = groupName;
    const fields = {
        lateGraceMinutes: v.int(b.lateGraceMinutes, { min: 0, max: 30, field: 'Grace period' }),
        defaultCapacity: v.int(b.defaultCapacity, { min: 2, max: 22, field: 'Players per match' }),
        ratingWindowHours: v.int(b.ratingWindowHours, { min: 12, max: 168, field: 'Rating window' })
    };
    for (const [k, val] of Object.entries(fields)) if (val !== undefined) s[k] = val;
    if (typeof b.autoReminders === 'boolean') s.autoReminders = b.autoReminders;
    await s.save();
    res.json(settingsView(s));
};

// @route POST /api/organizer/test-email  — sends the organizer a test email and reports the real error
export const testEmail = async (req, res) => {
    const method = emailMethod();
    if (!method) throw httpError(400, 'Email is not set up on the server (no BREVO_API_KEY or Gmail settings)');
    try {
        await sendTestEmail(req.user.email, req.user.name);
    } catch (err) {
        const blocked = /timeout|ETIMEDOUT|ECONNREFUSED|ENETUNREACH/i.test(err.message) && method === 'gmail';
        throw httpError(502, blocked
            ? 'Gmail could not be reached. Render\'s free plan blocks this; set up Brevo (see DEPLOY.md).'
            : `Sending failed: ${err.message}`);
    }
    res.json({ ok: true, method, to: req.user.email });
};

// @route GET /api/organizer/invite  — for building share links
export const getInvite = async (req, res) => {
    res.json({ inviteCode: (await getSettings()).inviteCode });
};

// @route POST /api/organizer/test-push  — sends the organizer's own phones a notification
export const testPush = async (req, res) => {
    if (!publicKey()) throw httpError(400, 'Phone notifications are not set up on the server (VAPID keys are missing)');
    const reached = await notifyUsers([req.user._id], { title: 'Test notification ✅', body: 'Notifications from the app are working.', url: '/organizer' });
    if (!reached) throw httpError(400, 'No phone to send to: turn Notifications on in Me on this phone first');
    res.json({ ok: true });
};

// @route POST /api/organizer/invite/reset  — old link stops working
export const resetInvite = async (req, res) => {
    const s = await getSettings();
    s.inviteCode = newInviteCode();
    await s.save();
    res.json(settingsView(s));
};

// @route PUT /api/organizer/players/:id/level  { level: 1-5 | null }  — null releases the player
export const setLevel = async (req, res) => {
    v.requireId(req.params.id, 'player');
    const player = await Player.findById(req.params.id);
    if (!player) throw httpError(404, 'Player not found');

    const level = req.body?.level === null ? null : v.int(req.body?.level, { min: 1, max: 5, field: 'Level', required: true });
    const from = player.overall;
    player.lockedLevel = level;
    player.adjustment = undefined; // a level replaces any older correction
    // The organizer's call is the truth: a level set by hand (or released) also resets the
    // "best this year" the player sees, so an earlier, higher level can't stay on their crest.
    player.bestLevel = undefined;
    if (level) player.overall = LEVEL_OVERALL[level];
    // From here the next recalculation may move at most one step.
    if (player.ratingAnchor?.key) player.ratingAnchor.base = player.overall;
    await player.save();
    if (level) await RatingHistory.create({ player: player._id, kind: 'level', from, to: player.overall, level });
    await recomputeStandings();

    const fresh = await Player.findById(player._id);
    res.json(organizerPlayer(fresh, await User.findById(fresh.user)));
};

// @route GET /api/organizer/players/:id/report  — why this player went up or down
export const getReport = async (req, res) => {
    v.requireId(req.params.id, 'player');
    const player = await Player.findById(req.params.id);
    if (!player) throw httpError(404, 'Player not found');
    res.json(await playerReport(player));
};

// @route GET /api/organizer/favorites  — ids of the organizer's starred players
export const getFavorites = async (req, res) => {
    res.json((req.user.favoritePlayers || []).map(String));
};

// @route PUT /api/organizer/players/:id/favorite  { favorite: true|false }
export const setFavorite = async (req, res) => {
    v.requireId(req.params.id, 'player');
    if (!(await Player.exists({ _id: req.params.id }))) throw httpError(404, 'Player not found');
    const change = req.body?.favorite === false
        ? { $pull: { favoritePlayers: req.params.id } }
        : { $addToSet: { favoritePlayers: req.params.id } };
    const user = await User.findByIdAndUpdate(req.user._id, change, { returnDocument: 'after' });
    res.json(user.favoritePlayers.map(String));
};

// @route POST /api/organizer/disputes  { matchId, playerId, decision: accept|reject }
export const resolveDispute = async (req, res) => {
    const matchId = v.requireId(req.body?.matchId, 'match');
    const playerId = v.requireId(req.body?.playerId, 'player');
    const decision = req.body?.decision;
    if (!['accept', 'reject'].includes(decision)) throw httpError(400, 'Invalid decision');

    const match = await Match.findById(matchId);
    const entry = match?.attendance.find(a => String(a.player) === playerId);
    if (!entry || entry.dispute.state !== 'pending') throw httpError(404, 'No open request');

    entry.dispute.state = decision === 'accept' ? 'accepted' : 'rejected';
    entry.dispute.resolvedAt = new Date();
    await match.save();
    if (match.status === 'completed') await recomputeStandings();

    notifyPlayers([playerId], {
        title: decision === 'accept' ? 'Arrival time corrected ✅' : 'Arrival time kept',
        body: `${match.place}: the organizer ${decision === 'accept' ? 'accepted' : 'did not accept'} your request.`,
        url: '/me'
    }).catch(() => {});
    res.json({ ok: true });
};

// @route DELETE /api/organizer/players/:id  — remove a member from the group
export const removeMember = async (req, res) => {
    v.requireId(req.params.id, 'player');
    const player = await Player.findById(req.params.id);
    if (!player) throw httpError(404, 'Player not found');
    const user = await User.findById(player.user);
    if (user?.role === 'organizer') throw httpError(400, 'You cannot remove the organizer');

    await Promise.all([
        PeerRating.deleteMany({ $or: [{ rater: player._id }, { ratee: player._id }] }),
        RatingHistory.deleteMany({ player: player._id }),
        Preference.deleteOne({ player: player._id }),
        Preference.updateMany({}, { $pull: { with: player._id, avoid: player._id } }),
        Match.updateMany({ status: 'upcoming' }, { $pull: { rsvps: { player: player._id }, teamA: player._id, teamB: player._id } }),
        Feedback.deleteMany({ userId: player.user }),
        User.updateMany({}, { $pull: { favoritePlayers: player._id } })
    ]);
    await player.deleteOne();
    if (user) await user.deleteOne();
    await recomputeStandings();
    res.json({ ok: true });
};

// @route GET /api/leaders?period=month|season|all  — the awards table, for every member
export const getLeaders = async (req, res) => {
    const period = req.query.period || 'season';
    if (!PERIODS.includes(period)) throw httpError(400, 'Invalid period');
    res.json(await leaders(period, { isOrganizer: req.user.role === 'organizer', player: req.player }));
};

// @route GET /api/home  — everything the Home tab needs in one request
/** How long after kick-off Home keeps showing the match (playing, then its result). */
const TODAY_FOR = 14 * 3600 * 1000;

export const home = async (req, res) => {
    await finalizeDueMatches();
    runDueJobs(); // in the background: reminders and emails must never slow a screen down

    const me = req.player ? String(req.player._id) : null;
    const viewer = { player: req.player, isOrganizer: req.user.role === 'organizer' };

    const next = await Match.findOne({ status: 'upcoming', kickoff: { $gt: new Date() } }).sort({ kickoff: 1 });
    if (next) await markSeen(next, req.player); // Home shows the next match, so it counts as seen.
    // Match day, after kick-off: the match being played, or today's result (shown for 14 hours).
    const today = await Match.findOne({ status: { $in: ['upcoming', 'completed'] }, kickoff: { $lte: new Date(), $gt: new Date(Date.now() - TODAY_FOR) } }).sort({ kickoff: -1 });

    const toRate = me ? await Match.find({
        status: 'completed',
        ratingsFinalized: false,
        ratingAssignments: { $elemMatch: { rater: me, done: false } }
    }).select('place kickoff ratingsClosesAt ratingAssignments').lean() : [];

    const todo = {
        rate: toRate.map(m => ({
            matchId: String(m._id),
            place: m.place,
            kickoff: m.kickoff,
            closesAt: m.ratingsClosesAt,
            count: m.ratingAssignments.find(a => String(a.rater) === me)?.ratees.length || 0
        }))
    };

    if (viewer.isOrganizer) {
        const [disputes, needResult] = await Promise.all([
            Match.countDocuments({ 'attendance.dispute.state': 'pending' }),
            Match.find({ status: 'upcoming', kickoff: { $lte: new Date() } }).select('place kickoff').lean()
        ]);
        todo.disputes = disputes;
        todo.needResult = needResult.map(m => ({ matchId: String(m._id), place: m.place, kickoff: m.kickoff }));
    }

    const settings = await getSettings();
    res.json({
        groupName: settings.groupName,
        next: next ? await matchView(next, viewer) : null,
        today: today ? await matchView(today, viewer) : null,
        todo
    });
};

// @route GET /api/organizer/summary?week=2026-11-28  — the weekly summary (default: this week so far)
export const getSummary = async (req, res) => {
    const week = req.query.week || weekOf(new Date());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(week) || Number.isNaN(new Date(week).getTime())) throw httpError(400, 'Invalid week');
    res.json(await weeklySummary(week));
};
