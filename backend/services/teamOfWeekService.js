/**
 * Team of the Week: the five players with the highest rating after their matches this week.
 *
 * A player's score is the average of their rating after each match they played in the week
 * (Saturday to Friday, on the group's clock). Only players who played at least one match are in it.
 * Players who hid their ratings are left out. Ties go to whoever played more matches, then scored
 * more goals, then a fixed order, so the same week always gives the same team.
 *
 * It is worked out from the matches every time it is asked for, so it is always live: a result or a
 * finished rating round changes it at once. When the week is over the scheduler saves it (see
 * saveFinishedWeek), so past weeks keep the team they had.
 */
import Match from '../models/Match.js';
import Player from '../models/Player.js';
import Poll from '../models/Poll.js';
import RatingHistory from '../models/RatingHistory.js';
import User from '../models/User.js';
import { lastWeek, weekRange } from './summaryService.js';
import { publicPlayer } from './views.js';

export const TEAM_SIZE = 5;

/** One player as the team shows them: the public card without any rating figures, plus their week. */
const cardOf = (player, viewer, period) => {
    const { overall, provisional, attrs, level, tier, ...card } = publicPlayer(player, { viewer }); // eslint-disable-line no-unused-vars
    return { ...card, period };
};

/**
 * candidates: [{ playerId, ratings: [rating after each match], matches, goals }]
 * Returns the best `size`, best first, each with the `average` it was ranked by.
 */
export const pickTeam = (candidates, size = TEAM_SIZE) => candidates
    .filter(c => c.ratings.length > 0)
    .map(c => ({ ...c, average: c.ratings.reduce((sum, x) => sum + x, 0) / c.ratings.length }))
    .sort((a, b) => b.average - a.average || b.matches - a.matches || b.goals - a.goals || a.playerId.localeCompare(b.playerId))
    .slice(0, size);

/** Everyone who played in the week, with the ratings they had after each match. */
export const weekCandidates = async (week) => {
    const { start, end } = weekRange(week);
    const matches = await Match.find({ status: 'completed', kickoff: { $gte: start, $lt: end } }).select('stats').lean();
    if (!matches.length) return [];
    const ids = matches.map(m => m._id);
    const goals = new Map();
    for (const m of matches) for (const s of m.stats || []) goals.set(String(s.player), (goals.get(String(s.player)) || 0) + (s.goals || 0));
    const rows = await RatingHistory.find({ kind: 'match', match: { $in: ids } }).select('player to').lean();
    const byPlayer = new Map();
    for (const r of rows) byPlayer.set(String(r.player), [...(byPlayer.get(String(r.player)) || []), r.to]);
    return [...byPlayer].map(([playerId, ratings]) => ({ playerId, ratings, matches: ratings.length, goals: goals.get(playerId) || 0 }));
};

/** The team as the app shows it. Never carries a rating number. */
export const teamOfWeek = async (week, viewer = null) => {
    const { start, end } = weekRange(week);
    const candidates = await weekCandidates(week);
    const players = await Player.find({ _id: { $in: candidates.map(c => c.playerId) }, ratingsHidden: { $ne: true } });
    const byId = new Map(players.map(p => [String(p._id), p]));
    const team = pickTeam(candidates.filter(c => byId.has(c.playerId)));
    return {
        week, start, end,
        live: Date.now() < +end,
        final: false,
        players: team.map(c => cardOf(byId.get(c.playerId), viewer, { matches: c.matches, goals: c.goals })),
        // Weeks before this one, newest first, for the History tab.
        weeks: (await Poll.find({ type: 'team', auto: true }).sort({ week: -1 }).limit(12).select('week').lean()).map(p => p.week)
    };
};

/**
 * A finished week as saved. Falls back to working it out when it wasn't saved
 * (a week from before this feature, or the server was asleep).
 */
export const teamOfPastWeek = async (week, viewer = null) => {
    const saved = await Poll.findOne({ type: 'team', auto: true, week }).lean();
    if (!saved) return teamOfWeek(week, viewer);
    const players = await Player.find({ _id: { $in: saved.winners } });
    const byId = new Map(players.map(p => [String(p._id), p]));
    const stats = new Map((saved.candidateStats || []).map(s => [String(s.playerId), s]));
    const { start, end } = weekRange(week);
    return {
        week, start, end, live: false, final: true,
        // People who left the group since drop out of the picture.
        players: saved.winners.map(String).filter(id => byId.has(id))
            .map(id => cardOf(byId.get(id), viewer, { matches: stats.get(id)?.matches || 0, goals: stats.get(id)?.goals || 0 })),
        weeks: (await Poll.find({ type: 'team', auto: true }).sort({ week: -1 }).limit(12).select('week').lean()).map(p => p.week)
    };
};

const weekRangeFilter = (week) => {
    const { start, end } = weekRange(week);
    return { kickoff: { $gte: start, $lt: end } };
};

/**
 * Saves last week's team once. Two requests at the same moment can't save it twice: the unique index
 * on (type, week) refuses the second. Returns true when this call saved it.
 */
export const saveFinishedWeek = async (now = new Date()) => {
    const week = lastWeek(now);
    if (await Poll.exists({ type: 'team', week })) return false;
    const candidates = await weekCandidates(week);
    if (!candidates.length) return false;
    const eligible = new Set((await Player.find({ _id: { $in: candidates.map(c => c.playerId) }, ratingsHidden: { $ne: true } }).select('_id').lean()).map(p => String(p._id)));
    const team = pickTeam(candidates.filter(c => eligible.has(c.playerId)));
    if (!team.length) return false;
    // The team can only be saved once the week's ratings are in: a match still waiting for its rating round is not final.
    const pending = await Match.exists({ ...weekRangeFilter(week), status: 'completed', ratingsFinalized: { $ne: true }, ratingsClosesAt: { $gt: now } });
    if (pending) return false;
    // A saved team needs an owner: the organizer, or (in a group without one) the top player's account.
    const organizer = await User.findOne({ role: 'organizer' }).select('_id').lean();
    const createdBy = organizer?._id ?? (await Player.findById(team[0].playerId).select('user').lean()).user;
    try {
        await Poll.create({
            createdBy,
            title: `Team of the Week ${week}`, type: 'team', auto: true, week,
            candidates: team.map(c => c.playerId), winners: team.map(c => c.playerId), winner: team[0].playerId,
            candidateStats: team.map(c => ({ playerId: c.playerId, avgRating: Math.round(c.average * 10) / 10, goals: c.goals, matches: c.matches })),
            isActive: false, closedAt: now
        });
        return true;
    } catch (err) {
        if (err?.code === 11000) return false; // someone else saved it a moment earlier
        throw err;
    }
};

