/**
 * The organizer's weekly summary, for the week that just ended (Saturday to Friday):
 * matches and results, who played and who didn't, drop-outs and lateness, rating rounds,
 * level changes, the week's awards, the waitlist, and what's coming next week.
 *
 * Sent once on Saturday morning as a phone notification (short) and an email (in full),
 * and readable any time on the Organizer page.
 */
import Match from '../models/Match.js';
import Player from '../models/Player.js';
import User from '../models/User.js';
import Poll from '../models/Poll.js';
import Feedback from '../models/Feedback.js';
import RatingHistory from '../models/RatingHistory.js';
import Settings from '../models/Settings.js';
import { levelOf, weekOf } from './ratingService.js';
import { formatKickoff, rsvpLists } from './matchService.js';
import { notifyUsers } from './pushService.js';
import { emailConfigured, sendNotificationEmail } from './emailService.js';

const DAY = 24 * 3600 * 1000;
const zone = () => process.env.TZ_DISPLAY || 'Africa/Cairo';

/** How far the group's clock is ahead of UTC at that moment, in ms. */
const offsetAt = (date) => new Date(date.toLocaleString('en-US', { timeZone: zone() })) - new Date(date.toLocaleString('en-US', { timeZone: 'UTC' }));

/** The moment a week ("2026-11-28", its Saturday) starts and ends on the group's clock. */
export const weekRange = (week) => {
    const midnight = new Date(`${week}T00:00:00Z`);
    const start = new Date(+midnight - offsetAt(midnight));
    const next = new Date(+midnight + 7 * DAY);
    return { start, end: new Date(+next - offsetAt(next)) };
};

/** The week before the one this moment is in. */
export const lastWeek = (now = new Date()) => weekOf(new Date(+weekRange(weekOf(now)).start - DAY));

const firstName = (p) => (p?.name || '?').split(' ')[0];

/** Everything the summary says, as data (the app shows it; the email is written from it). */
export const weeklySummary = async (week) => {
    const { start, end } = weekRange(week);
    const [players, matches, next, history, team, feedback] = await Promise.all([
        Player.find().select('name user createdAt').lean(),
        Match.find({ kickoff: { $gte: start, $lt: end } }).sort({ kickoff: 1 }).lean(),
        Match.find({ status: 'upcoming', kickoff: { $gte: new Date(), $lt: new Date(+end + 7 * DAY) } }).sort({ kickoff: 1 }).lean(),
        RatingHistory.find({ kind: 'match', at: { $gte: start } }).sort({ at: 1 }).lean(),
        Poll.findOne({ type: 'team', week }).lean(),
        Feedback.countDocuments({ createdAt: { $gte: start, $lt: end } })
    ]);
    const byId = new Map(players.map(p => [String(p._id), p]));
    const name = (id) => firstName(byId.get(String(id)));
    const played = matches.filter(m => m.status === 'completed');

    // Who played, and who didn't play at all.
    const count = new Map();
    for (const m of played) {
        const absent = new Set((m.attendance || []).filter(a => a.state === 'no_show').map(a => String(a.player)));
        for (const id of [...m.teamA, ...m.teamB].map(String)) if (!absent.has(id)) count.set(id, (count.get(id) || 0) + 1);
    }
    const members = players.filter(p => new Date(p.createdAt) < end);
    const attendance = [...count].sort((a, b) => b[1] - a[1] || name(a[0]).localeCompare(name(b[0]))).map(([id, n]) => ({ playerId: id, name: name(id), matches: n }));
    const missed = members.filter(p => !count.has(String(p._id))).map(p => ({ playerId: String(p._id), name: firstName(p) }));

    // Punctuality and drop-outs.
    const late = [];
    const noShows = [];
    for (const m of played) {
        for (const a of m.attendance || []) {
            if (a.dispute?.state === 'accepted') continue;
            if (a.state === 'late') late.push({ name: name(a.player), minutes: a.minutesLate, place: m.place });
            if (a.state === 'no_show') noShows.push({ name: name(a.player), place: m.place });
        }
    }
    const lateDrops = matches.flatMap(m => (m.lateDrops || []).map(d => ({ name: name(d.player), place: m.place })));

    // Rating rounds: how many finished their part (never who rated whom).
    const ratingRounds = played.filter(m => m.ratingAssignments?.length).map(m => ({
        place: m.place, kickoff: m.kickoff, done: m.ratingAssignments.filter(a => a.done).length, total: m.ratingAssignments.length, closed: !!m.ratingsFinalized
    }));

    // Level changes from this week's matches: first "from" against last "to", per player.
    const weekMatches = new Set(played.map(m => String(m._id)));
    const moves = new Map();
    for (const h of history) {
        if (!weekMatches.has(String(h.match))) continue;
        const k = String(h.player);
        moves.set(k, { from: moves.get(k)?.from ?? h.from, to: h.to });
    }
    const levels = [...moves].map(([id, mv]) => ({ playerId: id, name: name(id), from: levelOf(mv.from), to: levelOf(mv.to) })).filter(x => x.from !== x.to);

    return {
        week,
        start, end,
        // The current week, still going: the app shows it as live and refreshes it as things happen.
        live: Date.now() < +end,
        matches: matches.map(m => ({
            place: m.place, kickoff: m.kickoff, status: m.status,
            score: m.status === 'completed' ? m.score : null,
            players: [...(m.teamA || []), ...(m.teamB || [])].length,
            playerOfTheMatch: m.ratingsFinalized && m.mvp ? name(m.mvp) : null,
            waited: rsvpLists(m).waitlist.length,
            resultMissing: m.status === 'upcoming' && new Date(m.kickoff) < new Date()
        })),
        attendance, missed, late, noShows, lateDrops, ratingRounds,
        levelsUp: levels.filter(x => x.to > x.from),
        levelsDown: levels.filter(x => x.to < x.from),
        teamOfTheWeek: team ? team.winners.map(name) : null,
        newMembers: players.filter(p => new Date(p.createdAt) >= start && new Date(p.createdAt) < end).map(p => firstName(p)),
        feedback,
        next: next.map(m => ({ place: m.place, kickoff: m.kickoff, confirmed: rsvpLists(m).confirmed.length, capacity: m.capacity, waiting: rsvpLists(m).waitlist.length }))
    };
};

const list = (items) => (items.length ? items.join(', ') : 'nobody');

/** The summary as an email: short sections, one fact per line. */
export const summaryText = (s) => {
    const lines = [];
    const section = (title, rows) => { lines.push('', `— ${title} —`, ...rows); };
    section('Matches', s.matches.length ? s.matches.map(m => `${formatKickoff(m.kickoff)} · ${m.place}: ${
        m.status === 'cancelled' ? 'cancelled' : m.score ? `${m.score.a}-${m.score.b}, ${m.players} players${m.playerOfTheMatch ? `, Player of the Match ${m.playerOfTheMatch}` : ''}` : 'result missing'
    }${m.waited ? ` (${m.waited} on the waitlist)` : ''}`) : ['No matches this week.']);
    section('Who played', [
        ...s.attendance.map(a => `${a.name}: ${a.matches} match${a.matches > 1 ? 'es' : ''}`),
        `Didn't play: ${list(s.missed.map(m => m.name))}`
    ]);
    section('Punctuality', [
        `Late: ${list(s.late.map(l => `${l.name} (${l.minutes} min, ${l.place})`))}`,
        `Didn't show up: ${list(s.noShows.map(n => `${n.name} (${n.place})`))}`,
        `Dropped out in the last 24 hours: ${list(s.lateDrops.map(d => `${d.name} (${d.place})`))}`
    ]);
    section('Rating rounds', s.ratingRounds.length
        ? s.ratingRounds.map(r => `${r.place}: ${r.done} of ${r.total} rated${r.closed ? '' : ' (still open)'}`)
        : ['None this week.']);
    section('Levels', [
        `Up: ${list(s.levelsUp.map(l => `${l.name} (${l.from} → ${l.to})`))}`,
        `Down: ${list(s.levelsDown.map(l => `${l.name} (${l.from} → ${l.to})`))}`
    ]);
    if (s.teamOfTheWeek) section('Team of the Week', [s.teamOfTheWeek.join(', ')]);
    section('Coming up', s.next.length ? s.next.map(m => `${formatKickoff(m.kickoff)} · ${m.place}: ${m.confirmed}/${m.capacity} in${m.waiting ? `, ${m.waiting} waiting` : ''}`) : ['No match planned yet.']);
    const extra = [];
    if (s.newMembers.length) extra.push(`New members: ${list(s.newMembers)}`);
    if (s.feedback) extra.push(`New feedback: ${s.feedback}`);
    if (s.matches.some(m => m.resultMissing)) extra.push('Some results are still missing.');
    if (extra.length) section('Also', extra);
    return lines.join('\n').trim();
};

/** One line for the phone notification. */
export const summaryLine = (s) => {
    const played = s.matches.filter(m => m.score).length;
    const parts = [`${played} match${played === 1 ? '' : 'es'}`, `${s.attendance.length} players`];
    if (s.levelsUp.length) parts.push(`${s.levelsUp.length} levelled up`);
    if (s.missed.length) parts.push(`${s.missed.length} didn't play`);
    return parts.join(' · ');
};

/** On Saturday morning (or later, if the server was asleep): sends last week's summary once. */
export const sendWeeklySummary = async (now = new Date()) => {
    const local = new Date(now.toLocaleString('en-US', { timeZone: zone() }));
    if (local.getDay() === 6 && local.getHours() < 9) return false; // not before 9 am on Saturday
    if (!(await Match.exists({}))) return false;
    const week = lastWeek(now);
    // Claim the week first, so two requests at the same moment send one summary.
    const claimed = await Settings.updateOne({ key: 'main', lastSummaryWeek: { $ne: week } }, { $set: { lastSummaryWeek: week } });
    if (!claimed.modifiedCount) return false;

    const s = await weeklySummary(week);
    const organizers = await User.find({ role: 'organizer' }).select('name email preferences').lean();
    const url = `/organizer?tab=today&week=${week}`;
    const title = `📋 Your week · ${s.start.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: zone() })}`;
    await notifyUsers(organizers.map(u => u._id), { title, body: summaryLine(s), url });
    if (emailConfigured()) {
        for (const u of organizers.filter(o => o.preferences?.emailNotifications !== false)) {
            await sendNotificationEmail(u.email, u.name, { title, body: summaryText(s), url }).catch(err => console.error('Summary email failed:', err.message));
        }
    }
    return true;
};
