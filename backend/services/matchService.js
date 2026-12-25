/**
 * Match lifecycle rules: replies (in / out), the waitlist, results,
 * and the post-match rating round. No Express objects here.
 */
import Match from '../models/Match.js';
import Player from '../models/Player.js';
import PeerRating from '../models/PeerRating.js';
import { getSettings } from '../models/Settings.js';
import { assignRatings } from './ratingService.js';
import { absentFrom, recomputeStandings } from './standingsService.js';
import { keepInInbox, notifyPlayers } from './pushService.js';
import { formatWhen } from './messages.js';
import { broadcast } from './eventsService.js';

const LATE_DROP_WINDOW_MS = 24 * 60 * 60 * 1000;
/** How a match's votes are summarised (see summarizeVotes): 3 = moves not levels, middle vote, 3+ votes to count;
 *  4 = match rating from the share of room moved (4.5 to 9.5) and an award only when someone stood out. */
const VOTE_RULES = 4;
/** Each player is rated by this many teammates: with 5, most players still get 3 votes when a few don't vote. */
const VOTERS_PER_PLAYER = 5;

/** Someone marked as a no-show after the result: they leave the rating round, as a rater and as someone to rate. */
const dropFromRatingRound = async (match, playerId) => {
    match.ratingAssignments = match.ratingAssignments
        .filter(a => String(a.rater) !== playerId)
        .map(a => ({ rater: a.rater, ratees: a.ratees.filter(r => String(r) !== playerId), done: a.done }));
    await PeerRating.deleteMany({ match: match._id, $or: [{ rater: playerId }, { ratee: playerId }] });
};

/**
 * Someone turned ratings and voting off: the votes they still owe are dropped, so no round waits for them.
 * Votes they already gave count, and teammates go on rating them. A round nobody else has to finish closes.
 */
export const leaveRatingRounds = async (playerId) => {
    const waiting = { status: 'completed', ratingsFinalized: false, ratingAssignments: { $elemMatch: { rater: playerId, done: false } } };
    const ids = (await Match.find(waiting).select('_id').lean()).map(m => m._id);
    if (!ids.length) return;
    await Match.updateMany({ _id: { $in: ids } }, { $pull: { ratingAssignments: { rater: playerId, done: false } } });
    for (const match of await Match.find({ _id: { $in: ids }, ratingsFinalized: false })) {
        if (match.ratingAssignments.every(a => a.done)) await finalizeRatings(match);
    }
};

/** "Tue 17 Nov, 20:00" in the group's time zone, for notifications and emails. */
export const formatKickoff = (d) => formatWhen(d, 'en');

/**
 * Who is confirmed, waiting or out. "In" replies beyond capacity go on the waitlist
 * in the order they replied. Old "maybe" replies count as not answered.
 */
export const rsvpLists = (match) => {
    const ins = match.rsvps.filter(r => r.status === 'in').sort((a, b) => new Date(a.at) - new Date(b.at));
    return {
        confirmed: ins.slice(0, match.capacity).map(r => String(r.player)),
        waitlist: ins.slice(match.capacity).map(r => String(r.player)),
        out: match.rsvps.filter(r => r.status === 'out').map(r => String(r.player))
    };
};

/** 'confirmed', 'waitlist', 'out', or null for no answer. */
const placeOf = (lists, id) => ['confirmed', 'waitlist', 'out'].find(k => lists[k].includes(id)) || null;

/**
 * After replies or the size of a match changed: tells everyone who moved up from the waitlist.
 * Returns their ids.
 */
export const tellPromoted = (match, before, exceptId = null) => {
    const promoted = rsvpLists(match).confirmed.filter(p => before.waitlist.includes(p) && p !== exceptId);
    if (promoted.length && match.status === 'upcoming' && !hasKickedOff(match)) {
        notifyPlayers(promoted, { key: 'youreIn', vars: { place: match.place, kickoff: match.kickoff }, url: `/matches/${match._id}` }, { email: true }).catch(() => {});
    }
    return promoted;
};

/**
 * A match becomes history at the exact kick-off time: from then on replies are closed and
 * it's listed under Past, even before the organizer enters the result.
 */
export const hasKickedOff = (match, now = Date.now()) => new Date(match.kickoff).getTime() <= now;

/**
 * Sets a player's reply. When the match is full, "in" means a place on the waitlist. Records a
 * "late drop-out" when a confirmed player pulls out within 24 hours of kick-off, and tells
 * whoever moves up from the waitlist that they're in.
 * Returns what changed, for the organizer's alert: { from, to, promoted }.
 */
export const setRsvp = async (match, playerId, status, { byOrganizer = false } = {}) => {
    const id = String(playerId);
    const before = rsvpLists(match);
    const from = placeOf(before, id);
    const wasConfirmed = from === 'confirmed';

    const existing = match.rsvps.find(r => String(r.player) === id);
    if (existing?.status === status) return { from, to: from, promoted: [] };
    // A changed answer is told to the organizer at once, a first answer in the grouped alert.
    const reply = { status, at: new Date(), byOrganizer, from, told: from !== null && !byOrganizer };
    if (existing) Object.assign(existing, reply); // changing your mind puts you at the back of the queue
    else match.rsvps.push({ player: id, ...reply });

    const msToKickoff = new Date(match.kickoff) - Date.now();
    if (wasConfirmed && status !== 'in' && msToKickoff < LATE_DROP_WINDOW_MS && msToKickoff > -LATE_DROP_WINDOW_MS) {
        match.lateDrops.push({ player: id, at: new Date() });
    }

    // Someone leaving a published team leaves a hole: unpublish so the organizer re-checks.
    if (status !== 'in' && [...match.teamA, ...match.teamB].some(p => String(p) === id)) {
        match.teamA = match.teamA.filter(p => String(p) !== id);
        match.teamB = match.teamB.filter(p => String(p) !== id);
    }

    await match.save();

    return { from, to: placeOf(rsvpLists(match), id), promoted: tellPromoted(match, before, id) };
};

/**
 * Saves the result and starts the rating round. Safe to call again to correct
 * a result: everything is recomputed from scratch.
 */
export const completeMatch = async (match, { score, stats }) => {
    const firstTime = match.status !== 'completed';
    const settings = await getSettings();

    match.score = score;
    match.stats = stats;
    match.status = 'completed';
    match.teamsPublished = true;

    if (firstTime) {
        match.completedAt = new Date();
        const played = [...match.teamA, ...match.teamB].map(String);
        const noShows = absentFrom(match);
        const present = played.filter(p => !noShows.has(p));
        // Players who turned ratings and voting off are rated like everyone else, but aren't asked to vote.
        const off = new Set((await Player.find({ _id: { $in: present }, ratingsHidden: true }).select('_id').lean()).map(p => String(p._id)));
        const voters = present.filter(p => !off.has(p));
        match.ratingAssignments = assignRatings(present, VOTERS_PER_PLAYER, { voters }).map(a => ({ ...a, done: false }));
        match.ratingsClosesAt = new Date(Date.now() + settings.ratingWindowHours * 3600 * 1000);
        // Nobody to vote (a tiny match, or everyone turned voting off): there is no round to wait for.
        match.ratingsFinalized = !match.ratingAssignments.length;
        if (match.ratingsFinalized) match.voteRules = VOTE_RULES;
    }

    await match.save();
    await recomputeStandings();

    if (firstTime && match.ratingAssignments.length) {
        notifyPlayers(match.ratingAssignments.map(a => String(a.rater)), { key: 'rateTeammates', url: `/matches/${match._id}/rate` }).catch(() => {});
    }
    return match;
};

/**
 * Puts each risen rating in that player's own inbox (no phone notification: it's not urgent).
 * Not for players who turned ratings off. Drops are left quiet: the player still sees their rating on their own page, without a message about it.
 */
const noteRatings = async (allChanges) => {
    const changes = allChanges.filter(c => c.from === null || c.to > c.from);
    if (!changes.length) return;
    const players = await Player.find({ _id: { $in: changes.map(c => c.playerId) }, ratingsHidden: { $ne: true } }).select('user').lean();
    const userOf = new Map(players.map(p => [String(p._id), p.user]));
    for (const c of changes) {
        if (!userOf.has(c.playerId)) continue;
        await keepInInbox([userOf.get(c.playerId)], { key: 'ratingUp', vars: { from: c.from, to: c.to }, url: '/me' });
    }
};

/** Tells a match's Player of the Match (decided by the ratings) once the round has closed. */
const tellWinner = async (matchId, place) => {
    const { mvp } = await Match.findById(matchId).select('mvp').lean() || {};
    if (!mvp) return;
    notifyPlayers([String(mvp)], { key: 'potm', vars: { place }, url: `/matches/${matchId}` }, { email: true }).catch(() => {});
};

/** Closes the rating round: feeds the ratings into everyone's numbers, which also decides Player of the Match. */
export const finalizeRatings = async (match) => {
    if (match.ratingsFinalized) return match;
    match.ratingsFinalized = true;
    match.voteRules = VOTE_RULES;
    await match.save();
    await noteRatings(await recomputeStandings());
    await tellWinner(match._id, match.place);
    // The caller's copy, brought up to date.
    const { mvp, mvpTop, playerRatings } = await Match.findById(match._id).select('mvp mvpTop playerRatings').lean();
    Object.assign(match, { mvp, mvpTop, playerRatings });
    return match;
};

/** Finalizes every match whose rating window has passed. Called lazily whenever someone opens Home or Matches. */
export const finalizeDueMatches = async () => {
    const due = await Match.find({
        status: 'completed',
        ratingsFinalized: false,
        ratingsClosesAt: { $lte: new Date() }
    });
    if (!due.length) return 0;
    await Match.updateMany({ _id: { $in: due.map(m => m._id) } }, { $set: { ratingsFinalized: true, voteRules: VOTE_RULES } });
    await noteRatings(await recomputeStandings());
    for (const m of due) await tellWinner(m._id, m.place);
    broadcast('matches');
    broadcast('players');
    return due.length;
};

/** Player teams from the last few completed matches, for the balancer's variety rule. */
export const recentTeams = async (limit = 3) => {
    const last = await Match.find({ status: 'completed' }).sort({ kickoff: -1 }).limit(limit).select('teamA teamB').lean();
    return last.flatMap(m => [m.teamA.map(String), m.teamB.map(String)]);
};

/** Late = arrived after kick-off plus the group's grace period. */
export const checkIn = async (match, playerId, state, arrivedAt = new Date()) => {
    const settings = await getSettings();
    const id = String(playerId);
    match.attendance = match.attendance.filter(a => String(a.player) !== id);
    if (state === 'clear') return match.save();

    if (state === 'no_show') {
        match.attendance.push({ player: id, state: 'no_show' });
        if (match.status === 'completed' && !match.ratingsFinalized) await dropFromRatingRound(match, id);
    } else {
        const minutes = Math.round((arrivedAt - new Date(match.kickoff)) / 60000);
        const late = minutes > settings.lateGraceMinutes;
        match.attendance.push({
            player: id,
            state: late ? 'late' : 'on_time',
            arrivedAt,
            minutesLate: late ? minutes : 0
        });
    }
    await match.save();
    if (match.status === 'completed') await recomputeStandings();
    return match;
};

export const playersByIds = async (ids) => {
    const players = await Player.find({ _id: { $in: ids } });
    const map = new Map(players.map(p => [String(p._id), p]));
    return ids.map(id => map.get(String(id))).filter(Boolean);
};
