/**
 * PollService: business rules for Player of the Week / Month polls.
 *
 * Kept free of Express objects so the ranking and serialisation logic can be
 * unit-tested without a database.
 */
import Poll from '../models/Poll.js';
import Match from '../models/Match.js';
import { answerValue } from './ratingService.js';
import { ATTRIBUTES } from '../models/Player.js';

/** The votes. `minPlayed`: matches of the vote's period a member must have played to vote. */
export const POLL_CONFIG = {
    weekly: { matchesRequired: 3, candidateLimit: 5, picks: 1, minPlayed: 1, title: 'Player of the Week' },
    monthly: { matchesRequired: 12, candidateLimit: 5, picks: 1, minPlayed: 6, title: 'Player of the Month' }
};
/** Team of the Week isn't voted: the app picks the five best-rated players of each week. */
export const TEAM_SIZE = 5;

/** How many players one voter picks (and how many are crowned) in this kind of poll. */
export const picksFor = (type) => (type === 'team' || type === 'teamMonth' ? TEAM_SIZE : POLL_CONFIG[type]?.picks || 1);

/** Matches each player played in these matches (a no-show didn't play). */
export const playedCounts = (matches) => {
    const counts = new Map();
    for (const m of matches) {
        const absent = new Set((m.attendance || []).filter(a => a.state === 'no_show').map(a => String(a.player)));
        for (const id of [...(m.teamA || []), ...(m.teamB || [])].map(String)) if (!absent.has(id)) counts.set(id, (counts.get(id) || 0) + 1);
    }
    return counts;
};

/**
 * Who may vote and how much their vote counts: at least `minPlayed` of the period's matches,
 * weighted by matches played ÷ the most anyone played. Returns { canVote, weight, played, needed }.
 */
export const voterStanding = (type, counts, playerId) => {
    const played = counts.get(String(playerId)) || 0;
    const most = Math.max(1, ...counts.values());
    const needed = POLL_CONFIG[type]?.minPlayed ?? 1;
    return { canVote: played >= needed, weight: Math.round((played / most) * 100) / 100, played, needed };
};

export const isValidPollType = (type) => Object.prototype.hasOwnProperty.call(POLL_CONFIG, type);

/**
 * Performance in one match, out of 10: starts at 6, plus goals,
 * winning, and being voted MVP.
 */
export const matchPerformance = ({ goals = 0, won = false, mvp = false }) =>
    Math.min(10, Math.round((6 + goals * 0.8 + (won ? 0.5 : 0) + (mvp ? 1.5 : 0)) * 10) / 10);

/** Completed matches not yet used by a poll of this type. */
const pendingMatchFilter = async (type) => {
    const polls = await Poll.find({ type }).select('matchesIncluded').lean();
    const alreadyUsed = polls.flatMap(p => p.matchesIncluded);
    return { status: 'completed', _id: { $nin: alreadyUsed } };
};

export const getPendingMatchCount = async (type) => Match.countDocuments(await pendingMatchFilter(type));

export const getPendingMatches = async (type) =>
    Match.find(await pendingMatchFilter(type)).sort({ kickoff: -1 }).limit(POLL_CONFIG[type].matchesRequired);

/**
 * Averages each player's match performance and returns the top candidates
 * (highest average first; goals, then matches, break ties).
 */
export const rankCandidates = (matches, limit) => {
    const totals = new Map();

    for (const m of matches) {
        const a = m.score?.a ?? 0;
        const b = m.score?.b ?? 0;
        const sides = [...(m.teamA || []).map(id => [id, a > b]), ...(m.teamB || []).map(id => [id, b > a])];
        for (const [id, won] of sides) {
            const pid = String(id);
            const s = (m.stats || []).find(x => String(x.player) === pid) || {};
            const entry = totals.get(pid) || { playerId: pid, ratingSum: 0, goals: 0, matches: 0 };
            entry.ratingSum += matchPerformance({
                goals: s.goals, won,
                mvp: m.ratingsFinalized && m.mvp && String(m.mvp) === pid
            });
            entry.goals += s.goals || 0;
            entry.matches += 1;
            totals.set(pid, entry);
        }
    }

    return [...totals.values()]
        .map(e => ({
            playerId: e.playerId,
            avgRating: Math.round((e.ratingSum / e.matches) * 10) / 10,
            goals: e.goals,
            matches: e.matches
        }))
        .sort((x, y) =>
            y.avgRating - x.avgRating ||
            y.goals - x.goals ||
            y.matches - x.matches)
        .slice(0, limit);
};

/** Each candidate's points: the sum of the weights of the votes they got. */
export const pointsOf = (poll) => {
    const points = new Map();
    for (const vote of poll.votes) points.set(String(vote.playerId), (points.get(String(vote.playerId)) || 0) + (vote.weight ?? 1));
    return points;
};

/**
 * Picks the top `count` candidates: most points first, ties broken by the higher
 * average rating. Empty when nobody voted.
 */
export const pickWinners = (poll, count = 1) => {
    const counts = pointsOf(poll);
    if (counts.size === 0) return [];

    const ratingOf = (pid) => poll.candidateStats.find(s => String(s.playerId) === pid)?.avgRating || 0;
    return poll.candidates
        .filter(Boolean)
        .map(c => String(c._id ?? c))
        .sort((a, b) => (counts.get(b) || 0) - (counts.get(a) || 0) || ratingOf(b) - ratingOf(a))
        .slice(0, count);
};

/** The single winner (Player of the Week / Month), or null when nobody voted. */
export const pickWinner = (poll) => pickWinners(poll, 1)[0] ?? null;

/**
 * Converts a populated Poll into what the phone needs.
 * Never reveals who voted for whom: only whether *this* user voted, and for whom.
 */
export const serializePoll = (poll, viewerId, canManage = false, voter = null) => {
    const viewer = String(viewerId);
    // Counted in people, so percentages mean "share of voters who picked this player".
    const totalVotes = new Set(poll.votes.map(vote => String(vote.userId))).size;
    const myVotes = poll.votes.filter(vote => String(vote.userId) === viewer).map(vote => String(vote.playerId));
    const winnerIds = poll.winners?.length ? poll.winners.map(String) : poll.winner ? [String(poll.winner)] : [];

    const points = pointsOf(poll);
    const totalPoints = [...points.values()].reduce((s, x) => s + x, 0);

    const candidates = poll.candidates.filter(Boolean).map(player => {
        const pid = String(player._id);
        const snap = poll.candidateStats.find(s => String(s.playerId) === pid) || {};
        const votes = poll.votes.filter(v => String(v.playerId) === pid).length;
        const score = Math.round((points.get(pid) || 0) * 10) / 10;
        return {
            _id: pid,
            name: player.name,
            position: player.position,
            avatarUrl: player.avatarUrl,
            ...(canManage ? { overall: player.overall, avgRating: snap.avgRating || 0 } : {}),
            goals: snap.goals || 0,
            matches: snap.matches || 0,
            votes,
            points: score,
            percent: totalPoints ? Math.round(((points.get(pid) || 0) / totalPoints) * 100) : 0
        };
    });

    return {
        _id: String(poll._id),
        title: poll.title,
        type: poll.type,
        isActive: poll.isActive,
        createdAt: poll.createdAt,
        auto: !!poll.auto,
        week: poll.week || null,
        closesAt: poll.closesAt || null,
        // May this person vote, and how much does their vote count?
        voter: voter ? { canVote: voter.canVote, weight: voter.weight, played: voter.played, needed: voter.needed } : null,
        closedAt: poll.closedAt,
        canManage,
        picks: picksFor(poll.type),
        hasVoted: myVotes.length > 0,
        myVote: myVotes[0] ?? null,
        myVotes,
        totalVotes,
        winnerId: winnerIds[0] ?? null,
        winnerIds,
        // Members get them by name: the stored order is the performance ranking.
        candidates: canManage ? candidates : [...candidates].sort((a, b) => a.name.localeCompare(b.name))
    };
};

// ── Team of the Week ──────────────────────────────────────────────────────

/** How teammates rated a player in these answers, on 0-100 (all skills together). */
const ratedScore = (answers) => {
    const values = answers.flatMap(r => ATTRIBUTES.map(a => answerValue(r, a)).filter(x => x !== null));
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
};

/**
 * The five best-rated players of a week's matches. Ties: Player of the Match wins, then goals,
 * then matches played. ratings: [{ match, ratee, scores }]. Doesn't change anyone's rating.
 */
export const rankTeamOfWeek = (matches, ratings, size = TEAM_SIZE) => {
    const played = playedCounts(matches);
    const rows = [...played.keys()].map(id => {
        const mine = ratings.filter(r => String(r.ratee) === id);
        return {
            playerId: id,
            score: ratedScore(mine),
            mvp: matches.filter(m => m.ratingsFinalized && String(m.mvp) === id).length,
            goals: matches.reduce((n, m) => n + ((m.stats || []).find(s => String(s.player) === id)?.goals || 0), 0),
            matches: played.get(id)
        };
    }).filter(r => r.score !== null);
    return rows
        .sort((a, b) => b.score - a.score || b.mvp - a.mvp || b.goals - a.goals || b.matches - a.matches)
        .slice(0, size);
};
