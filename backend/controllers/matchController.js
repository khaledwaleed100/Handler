import Venue from '../models/Venue.js';
import Match from '../models/Match.js';
import Player from '../models/Player.js';
import PeerRating from '../models/PeerRating.js';
import Preference from '../models/Preference.js';
import { getSettings } from '../models/Settings.js';
import { httpError } from '../utils/httpError.js';
import * as v from '../utils/validate.js';
import { isOrganizer } from '../middlewares/authMiddleware.js';
import { matchListView, matchView, publicPlayer } from '../services/views.js';
import {
    checkIn, completeMatch, finalizeDueMatches, finalizeRatings, formatKickoff, hasKickedOff, playersByIds, recentTeams, rsvpLists, setRsvp, tellPromoted
} from '../services/matchService.js';
import { runDueJobs } from '../services/schedulerService.js';
import { sendChangeAlert, sendReplyAlert } from '../services/activityService.js';
import { balanceTeams, MAX_PLAYERS } from '../services/balancingService.js';
import { notifyEveryone, notifyPlayers } from '../services/pushService.js';
import { ATTRIBUTES } from '../models/Player.js';
import { BAR_MAX, BAR_MIN, NEUTRAL } from '../services/ratingService.js';
import { barOf, benchmarksView } from '../services/benchmarkService.js';
import { recomputeStandings } from '../services/standingsService.js';
import { listTrash, restoreMatch, trashMatch } from '../services/trashService.js';

const viewer = (req) => ({ player: req.player, isOrganizer: isOrganizer(req) });

const loadMatch = async (id) => {
    v.requireId(id, 'match');
    const match = await Match.findById(id);
    if (!match) throw httpError(404, 'Match not found');
    return match;
};

const requireUpcoming = (match) => {
    if (match.status !== 'upcoming') throw httpError(400, 'This match is not upcoming');
};

const PAGE_SIZE = 10;

// @route GET /api/matches/calendar?from=<iso>&to=<iso>  — every match in a date range, in short
export const calendar = async (req, res) => {
    const from = v.date(req.query.from, 'start');
    const to = v.date(req.query.to, 'end');
    if (to <= from || to - from > 100 * 24 * 3600 * 1000) throw httpError(400, 'Invalid date range');
    const matches = await Match.find({ kickoff: { $gte: from, $lt: to } }).sort({ kickoff: 1, _id: 1 })
        .select('place kickoff status capacity rsvps score').lean();
    const me = String(req.player?._id);
    res.json(matches.map(m => {
        const lists = rsvpLists(m);
        return {
            _id: String(m._id), place: m.place, kickoff: m.kickoff, status: m.status, capacity: m.capacity,
            confirmed: lists.confirmed.length,
            myPlace: lists.confirmed.includes(me) ? 'confirmed' : lists.waitlist.includes(me) ? 'waitlist' : null,
            score: m.status === 'completed' ? m.score : null
        };
    }));
};

// @route GET /api/matches?scope=upcoming|past&page=1
export const listMatches = async (req, res) => {
    await finalizeDueMatches();
    runDueJobs(); // in the background: reminders and emails must never slow a screen down
    const past = req.query.scope === 'past';
    const now = new Date();
    // A match moves to Past at kick-off, whether or not the result is in yet.
    const filter = past
        ? { $or: [{ status: { $in: ['completed', 'cancelled'] } }, { status: 'upcoming', kickoff: { $lte: now } }] }
        : { status: 'upcoming', kickoff: { $gt: now } };
    const pages = Math.max(1, Math.ceil((await Match.countDocuments(filter)) / PAGE_SIZE));
    const page = Math.min(pages, Math.max(1, Number.parseInt(req.query.page, 10) || 1));
    const order = past ? -1 : 1;
    const matches = await Match.find(filter).sort({ kickoff: order, _id: order }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE);
    res.json({ ...(await matchListView(matches, viewer(req))), page, pages });
};

// @route GET /api/matches/:id
export const getMatch = async (req, res) => {
    const match = await loadMatch(req.params.id);
    await markSeen(match, req.player);
    res.json(await matchView(match, viewer(req)));
};

/** Remembers that this player opened the match (organizer's "seen" list). */
export const markSeen = async (match, player) => {
    if (!player || match.seenBy.some(s => String(s.player) === String(player._id))) return;
    await Match.updateOne({ _id: match._id, 'seenBy.player': { $ne: player._id } }, { $push: { seenBy: { player: player._id, at: new Date() } } });
    match.seenBy.push({ player: player._id, at: new Date() });
};

const NOTIFY_KINDS = {
    // "Are you in?": everyone who hasn't answered yet.
    ask: (m, lists, all) => all.filter(id => ![...lists.confirmed, ...lists.waitlist, ...lists.out].includes(id)),
    // "Kick-off soon": confirmed players.
    soon: (m, lists) => lists.confirmed,
    // A nudge to those who haven't answered at all.
    remind: (m, lists, all) => all.filter(id => ![...lists.confirmed, ...lists.waitlist, ...lists.out].includes(id)),
    // Free message to everyone in the match (confirmed + waitlist).
    message: (m, lists) => [...lists.confirmed, ...lists.waitlist],
    // Full match details (place, time, map, teams) to everyone in the match.
    details: (m, lists) => [...lists.confirmed, ...lists.waitlist]
};

/** The "match details" message: everything a player needs, one fact per line. */
const detailsText = async (match, lists, note) => {
    const lines = [
        `📍 ${match.place}`,
        `🕒 ${formatKickoff(match.kickoff)}`,
        `👥 ${lists.confirmed.length}/${match.capacity} confirmed`
    ];
    if (match.mapUrl) lines.push(`🗺 ${match.mapUrl}`);
    if (match.teamsPublished && match.teamA.length && match.teamB.length) {
        const players = await playersByIds([...match.teamA, ...match.teamB].map(String));
        const nameOf = new Map(players.map(p => [String(p._id), p.name]));
        const names = (ids) => ids.map(id => nameOf.get(String(id)) || '?').join(', ');
        lines.push('', `🔴 Team A: ${names(match.teamA)}`, `🔵 Team B: ${names(match.teamB)}`);
    }
    if (note) lines.push('', note);
    return { title: `⚽ Match details: ${match.place}`, body: lines.join('\n') };
};

const notifyText = (kind, match, note) => {
    const when = formatKickoff(match.kickoff);
    const extra = note ? `
${note}` : '';
    if (kind === 'ask') return { title: `⚽ ${match.place} · ${when}`, body: `Are you in? Tap to answer.${extra}` };
    if (kind === 'remind') return { title: `⚽ ${match.place} · ${when}`, body: `You haven't answered yet. Are you in?${extra}` };
    if (kind === 'soon') return { title: `⏱ Kick-off soon: ${when}`, body: `${match.place}. Don't be late!${extra}` };
    return { title: `📣 ${match.place} · ${when}`, body: note || 'Message from the organizer.' };
};

// @route POST /api/matches/:id/notify  (organizer)  { kind: ask|remind|soon|message|details, note? }
// Sends phone notifications + emails. Each kind can be sent at most once every 30 minutes.
export const notifyGroup = async (req, res) => {
    const match = await loadMatch(req.params.id);
    requireUpcoming(match);
    const kind = req.body?.kind;
    if (typeof kind !== 'string' || !Object.hasOwn(NOTIFY_KINDS, kind)) throw httpError(400, 'Invalid notification');
    const note = v.str(req.body?.note, { max: 200, field: 'Message', required: kind === 'message' });
    if (kind !== 'message' && hasKickedOff(match)) throw httpError(400, 'The match has already kicked off');

    const last = [...match.notifications].reverse().find(n => n.kind === kind);
    if (last && Date.now() - new Date(last.at) < 30 * 60 * 1000) {
        throw httpError(429, 'You sent this less than 30 minutes ago');
    }

    const all = (await Player.find().select('_id').lean()).map(p => String(p._id)).filter(id => id !== String(req.player?._id));
    const lists = rsvpLists(match);
    const targets = NOTIFY_KINDS[kind](match, lists, all).filter(id => id !== String(req.player?._id));
    if (!targets.length) throw httpError(400, 'Nobody to notify for this');

    const text = kind === 'details' ? await detailsText(match, lists, note) : notifyText(kind, match, note);
    // Kept on the match so everyone (the organizer included) can read it on the match page.
    match.notifications.push({ kind, at: new Date(), recipients: targets.length, note: note || '' });
    await match.save();
    // Sent in the background: the organizer doesn't wait for every phone and email.
    notifyPlayers(targets, { ...text, url: `/matches/${match._id}` }, { email: true })
        .catch(err => console.error('Notify failed:', err.message));
    res.json({ recipients: targets.length, match: await matchView(match, viewer(req)) });
};

const readMatchFields = (b, { partial }) => {
    const out = {};
    const place = v.str(b.place, { min: 2, max: 80, field: 'Place', required: !partial });
    if (place !== undefined) out.place = place;
    const mapUrl = v.url(b.mapUrl, 'Map link');
    if (mapUrl !== undefined) out.mapUrl = mapUrl;
    if (b.kickoff !== undefined || !partial) out.kickoff = v.date(b.kickoff, 'kick-off time');
    const capacity = v.int(b.capacity, { min: 2, max: MAX_PLAYERS, field: 'Players' });
    if (capacity !== undefined) out.capacity = capacity;
    if (typeof b.repeatWeekly === 'boolean') out.repeatWeekly = b.repeatWeekly;
    return out;
};

// @route POST /api/matches  (organizer)
export const createMatch = async (req, res) => {
    const settings = await getSettings();
    const fields = readMatchFields(req.body || {}, { partial: false });
    const match = await Match.create({
        capacity: settings.defaultCapacity,
        ...fields,
        createdBy: req.user._id
    });
    await Venue.remember(match.place, match.mapUrl);
    notifyEveryone({
        title: 'New match ⚽',
        body: `${match.place} · ${formatKickoff(match.kickoff)}. Are you in?`,
        url: `/matches/${match._id}`
    }, req.user._id, { email: true }).catch(() => {}); // email too, for those without phone notifications
    res.status(201).json(await matchView(match, viewer(req)));
};

// @route PUT /api/matches/:id  (organizer)  { place, mapUrl, kickoff, capacity, repeatWeekly, cancelled, tell }
export const updateMatch = async (req, res) => {
    const match = await loadMatch(req.params.id);
    const fields = readMatchFields(req.body || {}, { partial: true });
    const before = rsvpLists(match);
    const confirmed = before.confirmed.length;
    if (fields.capacity !== undefined && fields.capacity < confirmed) {
        throw httpError(400, `${confirmed} players are already in. Ask someone to drop out first.`);
    }
    const moved = fields.kickoff !== undefined && fields.kickoff.getTime() !== match.kickoff.getTime();
    const relocated = fields.place !== undefined && fields.place !== match.place;
    Object.assign(match, fields);
    // A new time gets its own automatic reminders, even if the old time's were already sent.
    if (moved) match.notifications = match.notifications.filter(n => !String(n.kind).startsWith('auto'));
    if (req.body?.cancelled === true && match.status === 'upcoming') {
        match.status = 'cancelled';
        notifyPlayers([...before.confirmed, ...before.waitlist], {
            title: 'Match cancelled',
            body: `${match.place} · ${formatKickoff(match.kickoff)} is off.`,
            url: `/matches/${match._id}`
        }, { email: true }).catch(() => {});
    }
    await match.save();
    await Venue.remember(match.place, match.mapUrl);
    // Everyone who might still turn up: all but those who said no (and the organizer, who made the change).
    if (req.body?.tell === true && (moved || relocated) && match.status === 'upcoming') {
        const out = new Set(rsvpLists(match).out);
        const ids = (await Player.find().select('_id').lean()).map(p => String(p._id)).filter(pid => !out.has(pid) && pid !== String(req.player?._id));
        notifyPlayers(ids, {
            title: 'Match changed',
            body: `Now ${formatKickoff(match.kickoff)} at ${match.place}.`,
            url: `/matches/${match._id}`
        }, { email: true }).catch(() => {});
    }
    // A bigger match lets people in from the waitlist.
    alertOrganizer(sendChangeAlert(match, { promoted: tellPromoted(match, before) }));
    res.json(await matchView(match, viewer(req)));
};

// @route DELETE /api/matches/:id  (organizer)
// The match goes to the recycle bin for two days (see services/trashService.js), so it can be put back.
export const deleteMatch = async (req, res) => {
    const match = await loadMatch(req.params.id);
    const wasCompleted = await trashMatch(match._id, req.user?._id);
    if (wasCompleted) await recomputeStandings();
    res.json({ ok: true });
};

// @route GET /api/organizer/trash  (organizer)
export const getTrash = async (req, res) => res.json(await listTrash());

// @route POST /api/organizer/trash/:id/restore  (organizer)
export const restoreFromTrash = async (req, res) => {
    v.requireId(req.params.id, 'item');
    res.json(await restoreMatch(req.params.id));
};

const RSVP_STATES = ['in', 'out'];

/** In the background: an alert must never slow a reply down. */
const alertOrganizer = (job) => job.catch(err => console.error('Organizer alert failed:', err.message));

// @route POST /api/matches/:id/rsvp  { status }
export const rsvp = async (req, res) => {
    if (!req.player) throw httpError(404, 'Player profile not found');
    const match = await loadMatch(req.params.id);
    requireUpcoming(match);
    if (hasKickedOff(match)) throw httpError(400, 'Replies closed at kick-off');
    if (!RSVP_STATES.includes(req.body?.status)) throw httpError(400, 'Invalid reply');
    const change = await setRsvp(match, req.player._id, req.body.status);
    alertOrganizer(sendChangeAlert(match, { playerId: req.player._id, ...change }));
    alertOrganizer(sendReplyAlert(match._id));
    res.json(await matchView(match, viewer(req)));
};

// @route POST /api/matches/:id/roster  (organizer)  { playerId, status }
// For friends who reply on WhatsApp instead of in the app.
export const setRosterStatus = async (req, res) => {
    const match = await loadMatch(req.params.id);
    requireUpcoming(match);
    const playerId = v.requireId(req.body?.playerId, 'player');
    const status = req.body?.status;
    if (![...RSVP_STATES, 'remove'].includes(status)) throw httpError(400, 'Invalid reply');
    if (!(await Player.exists({ _id: playerId }))) throw httpError(404, 'Player not found');

    if (status === 'remove') {
        const before = rsvpLists(match);
        match.rsvps = match.rsvps.filter(r => String(r.player) !== playerId);
        match.teamA = match.teamA.filter(p => String(p) !== playerId);
        match.teamB = match.teamB.filter(p => String(p) !== playerId);
        await match.save();
        alertOrganizer(sendChangeAlert(match, { promoted: tellPromoted(match, before) }));
    } else {
        const { promoted } = await setRsvp(match, playerId, status, { byOrganizer: playerId !== String(req.player?._id) });
        alertOrganizer(sendChangeAlert(match, { promoted })); // the organizer knows about the change itself
    }
    res.json(await matchView(match, viewer(req)));
};

// @route POST /api/matches/:id/teams/suggest  (organizer)
// Returns the best 3 splits of the confirmed players.
export const suggestTeams = async (req, res) => {
    const match = await loadMatch(req.params.id);
    requireUpcoming(match);
    const ids = rsvpLists(match).confirmed;
    if (ids.length < 2) throw httpError(400, 'Need at least 2 confirmed players');

    const players = await playersByIds(ids);
    const preferences = (await Preference.find({ player: { $in: ids } }).lean())
        .map(p => ({ from: String(p.player), with: p.with.map(String), avoid: p.avoid.map(String) }));

    const options = balanceTeams(
        // Someone nobody has rated yet counts as average: their own self-rating shouldn't tilt the teams.
        players.map(p => ({ id: String(p._id), overall: p.provisional ? NEUTRAL : p.overall, position: p.position })),
        { preferences, recentTeams: await recentTeams(3), count: 3 }
    );
    res.json({ options, players: Object.fromEntries(players.map(p => [String(p._id), publicPlayer(p, { viewer: { isOrganizer: true } })])) });
};

// @route PUT /api/matches/:id/teams  (organizer)  { teamA, teamB, publish }
export const saveTeams = async (req, res) => {
    const match = await loadMatch(req.params.id);
    requireUpcoming(match);
    const teamA = v.idList(req.body?.teamA ?? [], { max: MAX_PLAYERS, field: 'Team A' });
    const teamB = v.idList(req.body?.teamB ?? [], { max: MAX_PLAYERS, field: 'Team B' });
    if (teamA.some(id => teamB.includes(id))) throw httpError(400, 'A player cannot be on both teams');

    const confirmed = new Set(rsvpLists(match).confirmed);
    if ([...teamA, ...teamB].some(id => !confirmed.has(id))) throw httpError(400, 'Only confirmed players can be in a team');

    const publish = req.body?.publish === true;
    const wasPublished = match.teamsPublished;
    const before = { a: [...match.teamA], b: [...match.teamB] };
    match.teamA = teamA;
    match.teamB = teamB;
    match.teamsPublished = publish || (wasPublished && req.body?.publish !== false);
    await match.save();

    if (publish && !wasPublished) {
        notifyPlayers([...teamA, ...teamB], {
            title: 'Teams are out 👕',
            body: `See your team for ${match.place}.`,
            url: `/matches/${match._id}`
        }, { email: true }).catch(() => {});
    } else if (wasPublished && match.teamsPublished) {
        // Changed after they were out: tell only the players whose team changed.
        const side = (ids, id) => (ids.map(String).includes(id) ? 'A' : null);
        const moved = [...teamA, ...teamB].filter(id => (side(before.a, id) ?? (side(before.b, id) && 'B')) !== (teamA.includes(id) ? 'A' : 'B'));
        if (moved.length) {
            notifyPlayers(moved, { title: 'Your team changed 👕', body: `Check the new teams for ${match.place}.`, url: `/matches/${match._id}` }).catch(() => {});
        }
    }
    res.json(await matchView(match, viewer(req)));
};

/** "Arrived" uses the current time only during the match; after that the organizer gives the minutes. */
const LIVE_CHECKIN_MS = 3 * 3600 * 1000;

// @route POST /api/matches/:id/checkin  (organizer)  { playerId, state: arrived|no_show|clear, arrivedAt?, minutesLate? }
export const checkInPlayer = async (req, res) => {
    const match = await loadMatch(req.params.id);
    if (match.status === 'cancelled') throw httpError(400, 'Match was cancelled');
    const playerId = v.requireId(req.body?.playerId, 'player');
    const state = req.body?.state;
    if (!['arrived', 'no_show', 'clear'].includes(state)) throw httpError(400, 'Invalid check-in');
    const minutesLate = v.int(req.body?.minutesLate, { min: 0, max: 180, field: 'Minutes late' });
    let arrivedAt = req.body?.arrivedAt ? v.date(req.body.arrivedAt, 'arrival time') : new Date();
    if (minutesLate !== undefined) {
        arrivedAt = new Date(new Date(match.kickoff).getTime() + minutesLate * 60_000);
    } else if (state === 'arrived' && !req.body?.arrivedAt && Date.now() - new Date(match.kickoff) > LIVE_CHECKIN_MS) {
        // Tapping "Arrived" days later would record days of lateness.
        throw httpError(400, 'The match was a while ago: say whether they were on time or how many minutes late');
    }

    const inMatch = rsvpLists(match).confirmed.includes(playerId) ||
        [...match.teamA, ...match.teamB].some(p => String(p) === playerId);
    if (!inMatch) throw httpError(400, 'That player is not in this match');

    await checkIn(match, playerId, state, arrivedAt);
    res.json(await matchView(match, viewer(req)));
};

// @route POST /api/matches/:id/result  (organizer)  { score: {a,b}, stats: [{player, goals}] }
export const saveResult = async (req, res) => {
    const match = await loadMatch(req.params.id);
    if (match.status === 'cancelled') throw httpError(400, 'Match was cancelled');
    if (!match.teamA.length || !match.teamB.length) throw httpError(400, 'Set the teams before entering a result');

    const score = {
        a: v.int(req.body?.score?.a, { min: 0, max: 99, field: 'Score', required: true }),
        b: v.int(req.body?.score?.b, { min: 0, max: 99, field: 'Score', required: true })
    };
    const inTeams = new Set([...match.teamA, ...match.teamB].map(String));
    const rawStats = Array.isArray(req.body?.stats) ? req.body.stats : [];
    if (rawStats.length > MAX_PLAYERS) throw httpError(400, 'Too many entries');
    const stats = rawStats.map(s => {
        const player = v.requireId(s?.player, 'player');
        if (!inTeams.has(player)) throw httpError(400, 'Stats can only be entered for players in the teams');
        return {
            player,
            goals: v.int(s.goals ?? 0, { min: 0, max: 50, field: 'Goals' })
        };
    }).filter(s => s.goals);

    await completeMatch(match, { score, stats });
    res.json(await matchView(match, viewer(req)));
};

// @route GET /api/matches/:id/rating-task  — who I should rate, plus everyone for the MVP vote
export const getRatingTask = async (req, res) => {
    const match = await loadMatch(req.params.id);
    if (match.status !== 'completed') throw httpError(400, 'The match has not finished');
    const me = String(req.player?._id);
    const task = match.ratingAssignments.find(a => String(a.rater) === me);
    if (!task) throw httpError(404, 'You have nothing to rate for this match');

    const everyone = await playersByIds([...match.teamA, ...match.teamB].map(String).filter(id => id !== me));
    // Where each bar starts (the player's current level) and the best player of each skill. These only draw the
    // bars: the screen never shows a number.
    const rated = await Player.find({ _id: { $in: task.ratees } }).select('attrs').lean();
    const starts = Object.fromEntries(rated.map(p => [String(p._id), Object.fromEntries(ATTRIBUTES.map(a => [a, barOf(p.attrs, a)]))]));
    res.json({
        starts,
        benchmarks: await benchmarksView(),
        matchId: String(match._id),
        place: match.place,
        kickoff: match.kickoff,
        done: task.done,
        closed: match.ratingsFinalized,
        closesAt: match.ratingsClosesAt,
        ratees: task.ratees.map(String),
        players: Object.fromEntries(everyone.map(p => [String(p._id), publicPlayer(p)])) // no ratings while rating
    });
};

// @route POST /api/matches/:id/ratings  { ratings: [{ratee, scores | levels, playAgain}] }
export const submitRatings = async (req, res) => {
    const match = await loadMatch(req.params.id);
    // The window can end a few minutes before the round is finalized: closed means closed.
    const over = match.ratingsClosesAt && match.ratingsClosesAt <= new Date();
    if (match.status !== 'completed' || match.ratingsFinalized || over) throw httpError(400, 'Rating for this match is closed');
    const me = String(req.player?._id);
    const task = match.ratingAssignments.find(a => String(a.rater) === me);
    if (!task) throw httpError(403, 'You have nothing to rate for this match');
    if (task.done) throw httpError(409, 'You already rated this match');

    const assigned = new Set(task.ratees.map(String));
    const list = Array.isArray(req.body?.ratings) ? req.body.ratings : [];
    if (list.length !== assigned.size) throw httpError(400, 'Please rate every player on the list');

    const ratedPlayers = await Player.find({ _id: { $in: [...assigned] } }).select('attrs').lean();
    const attrsOf = new Map(ratedPlayers.map(p => [String(p._id), p.attrs]));

    const docs = list.map(r => {
        const ratee = v.requireId(r?.ratee, 'player');
        if (!assigned.has(ratee)) throw httpError(400, 'You can only rate the players you were given');
        // Bars: where the voter put each skill (25-95), and where it stood when they voted.
        if (r.levels !== undefined) {
            const levels = {}, from = {};
            for (const a of ATTRIBUTES) {
                levels[a] = v.int(r.levels?.[a], { min: BAR_MIN, max: BAR_MAX, field: a, required: true });
                from[a] = barOf(attrsOf.get(ratee), a);
            }
            return { match: match._id, rater: me, ratee, levels, from, playAgain: v.bool(r.playAgain, 'Play again') };
        }
        // Five-a-side: everyone attacks, defends and goes in goal, so all six are rated.
        const scores = {};
        for (const a of ATTRIBUTES) {
            const val = v.int(r.scores?.[a], { min: 1, max: 5, field: a, required: true });
            // Only three answers: below average (2), average (3), above average (4). An old copy
            // of the app could still send 1 or 5: they're saved as below and above.
            if (val !== undefined) scores[a] = Math.min(4, Math.max(2, val));
        }
        return { match: match._id, rater: me, ratee, scores, playAgain: v.bool(r.playAgain, 'Play again') };
    });
    if (new Set(docs.map(d => String(d.ratee))).size !== docs.length) throw httpError(400, 'Duplicate player');

    // Mark done first (atomically) so a double-tap can't submit twice.
    const marked = await Match.updateOne(
        { _id: match._id, ratingAssignments: { $elemMatch: { rater: me, done: false } } },
        { $set: { 'ratingAssignments.$.done': true } }
    );
    if (!marked.modifiedCount) throw httpError(409, 'You already rated this match');

    await PeerRating.insertMany(docs);

    // Everyone has rated: no need to wait for the window to close.
    const fresh = await Match.findById(match._id);
    if (fresh.ratingAssignments.every(a => a.done)) await finalizeRatings(fresh);

    res.json({ ok: true });
};

// @route POST /api/matches/:id/finalize-ratings  (organizer) — close the rating round now
export const closeRatings = async (req, res) => {
    const match = await loadMatch(req.params.id);
    if (match.status !== 'completed') throw httpError(400, 'The match has not finished');
    await finalizeRatings(match);
    res.json(await matchView(match, viewer(req)));
};
