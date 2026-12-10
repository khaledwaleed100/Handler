/**
 * The automatic awards, week by week and month by month (weeks run Saturday to Friday; Friday is
 * the rest day, so there are no Friday matches).
 *
 *   During the week:  "Team of the Week so far" is worked out live from teammates' ratings.
 *   Friday 9 am:      the Team of the Week is final, and the Player of the Week vote opens for
 *                     24 hours (candidates: the week's five best-rated players).
 *   The vote closes:  the winner is shown for 24 hours, then moves to History.
 *   Month:            the same on the 1st at 9 am, for the month before (Team of the Month and the
 *                     Player of the Month vote; both need 6 matches played that month).
 *
 * Cancelling the week's last match finishes the week straight away.
 * None of this changes anyone's rating.
 */
import Match from '../models/Match.js';
import Poll from '../models/Poll.js';
import Player from '../models/Player.js';
import PeerRating, { COUNTED } from '../models/PeerRating.js';
import User from '../models/User.js';
import { playedCounts, pickWinners, picksFor, POLL_CONFIG, TEAM_SIZE } from './pollService.js';
import { answerValue, weekOf } from './ratingService.js';
import { ATTRIBUTES } from '../models/Player.js';
import { weekRange } from './summaryService.js';
import { notifyEveryone, notifyPlayers } from './pushService.js';
import { broadcast } from './eventsService.js';
import { publicPlayer } from './views.js';
import { refreshBadges } from './badgeService.js';

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
/** Votes stay open, and results stay on the Vote screen, this long. */
export const SHOWN_FOR = DAY;
/** Monthly awards need this many matches played in the month. */
export const MONTH_MIN_MATCHES = 6;
const zone = () => process.env.TZ_DISPLAY || 'Africa/Cairo';
const offsetAt = (date) => new Date(date.toLocaleString('en-US', { timeZone: zone() })) - new Date(date.toLocaleString('en-US', { timeZone: 'UTC' }));
/** A wall-clock time on the group's clock ("2026-12-11", 9) as a real moment. */
const at = (day, hour) => {
    const utc = new Date(`${day}T${String(hour).padStart(2, '0')}:00:00Z`);
    return new Date(+utc - offsetAt(utc));
};

/** "2026-12" for a moment, on the group's clock. */
export const monthOf = (date) => {
    const local = new Date(new Date(date).toLocaleString('en-US', { timeZone: zone() }));
    return `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}`;
};
export const monthRange = (month) => {
    const [y, m] = month.split('-').map(Number);
    const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
    return { start: at(`${month}-01`, 0), end: at(`${next}-01`, 0), finalAt: at(`${next}-01`, 9) };
};
/** Friday of a week, 9 am: the week's awards are final. */
export const weekFinalAt = (week) => at(new Date(Date.parse(`${week}T00:00:00Z`) + 6 * DAY).toISOString().slice(0, 10), 9);

/**
 * The best-rated players of some matches, from teammates' answers so far (all skills together).
 * Playing more counts: each player's average is pulled toward the group's average as if they had
 * played SHRINK_MATCHES more average matches, so one great game weighs less than three good ones
 * (1 match: two-thirds of the way; 3 matches: 40%). `score` stays the plain average shown to people.
 * When the period had 2 or more matches, players who played at least 2 of them always come
 * first; someone who played once only gets in when there aren't enough of those.
 * Ties: Player of the Match wins, then goals, then matches played.
 */
export const SHRINK_MATCHES = 2;
export const PREFER_MATCHES = 2;
export const rankPlayers = (matches, ratings, { size = TEAM_SIZE, minMatches = 1 } = {}) => {
    const played = playedCounts(matches);
    const rows = [...played.keys()]
        .filter(id => played.get(id) >= minMatches)
        .map(id => {
            // One score for each match (the average of everything said about him in it); the week's score
            // is the plain average of those, so every match counts the same however many people voted.
            const perMatch = new Map();
            for (const r of ratings) {
                if (String(r.ratee) !== id) continue;
                const values = ATTRIBUTES.map(a => answerValue(r, a)).filter(x => x !== null);
                if (values.length) perMatch.set(String(r.match), [...(perMatch.get(String(r.match)) || []), ...values]);
            }
            const matchScores = [...perMatch.values()].map(vs => vs.reduce((a, b) => a + b, 0) / vs.length);
            return {
                playerId: id,
                score: matchScores.length ? matchScores.reduce((a, b) => a + b, 0) / matchScores.length : null,
                mvp: matches.filter(m => m.ratingsFinalized && String(m.mvp) === id).length,
                goals: matches.reduce((n, m) => n + ((m.stats || []).find(s => String(s.player) === id)?.goals || 0), 0),
                matches: played.get(id)
            };
        })
        .filter(r => r.score !== null);
    const mean = rows.length ? rows.reduce((s, r) => s + r.score, 0) / rows.length : 0;
    const fair = (r) => (r.score * r.matches + mean * SHRINK_MATCHES) / (r.matches + SHRINK_MATCHES);
    const need = Math.min(PREFER_MATCHES, matches.length);
    const regular = (r) => (r.matches >= need ? 1 : 0);
    return rows
        .sort((a, b) => regular(b) - regular(a) || fair(b) - fair(a) || b.mvp - a.mvp || b.goals - a.goals || b.matches - a.matches)
        .slice(0, size);
};

const periodData = async (start, end) => {
    const matches = await Match.find({ status: 'completed', kickoff: { $gte: start, $lt: end } })
        .select('kickoff teamA teamB stats mvp attendance ratingsFinalized').lean();
    const ratings = matches.length ? await PeerRating.find({ match: { $in: matches.map(m => m._id) }, ...COUNTED }).select('match ratee scores levels').lean() : [];
    return { matches, ratings };
};

/** The live "so far" teams for this week and this month, as player cards. */
export const liveAwards = async (now = new Date()) => {
    const week = weekOf(now);
    const month = monthOf(now);
    const w = weekRange(week);
    const mo = monthRange(month);
    const [weekData, monthData] = await Promise.all([periodData(w.start, now), periodData(mo.start, now)]);
    const weekTeam = rankPlayers(weekData.matches, weekData.ratings);
    const monthTeam = rankPlayers(monthData.matches, monthData.ratings, { minMatches: MONTH_MIN_MATCHES });
    const players = await Player.find({ _id: { $in: [...weekTeam, ...monthTeam].map(r => r.playerId) } });
    const cards = new Map(players.map(p => [String(p._id), publicPlayer(p)]));
    // Each player's card plus what they did in this week or month (for the team's accordion).
    const card = (r) => cards.get(r.playerId) && { ...cards.get(r.playerId), period: { matches: r.matches, goals: r.goals } };
    return {
        week: { week, matches: weekData.matches.length, final: !!(await Poll.exists({ type: 'team', week })), team: weekTeam.map(card).filter(Boolean) },
        month: { month, matches: monthData.matches.length, minMatches: MONTH_MIN_MATCHES, final: !!(await Poll.exists({ type: 'teamMonth', week: month })), team: monthTeam.map(card).filter(Boolean) }
    };
};

/** Saves a finished team, once. */
const saveTeam = async (type, period, title, matches, team, now) => {
    if (team.length < TEAM_SIZE || await Poll.exists({ type, week: period })) return null;
    const organizer = await User.findOne({ role: 'organizer' }).select('_id').lean();
    try {
        return await Poll.create({
            createdBy: organizer?._id, title, type, auto: true, week: period, isActive: false, closedAt: now,
            candidates: team.map(r => r.playerId), winners: team.map(r => r.playerId), winner: team[0].playerId,
            candidateStats: team.map(r => ({ playerId: r.playerId, avgRating: Math.round(r.score * 10) / 10, goals: r.goals, matches: r.matches })),
            matchesIncluded: matches.map(m => m._id)
        });
    } catch (err) {
        if (err.code === 11000) return null; // saved by a request running at the same moment
        throw err;
    }
};

/** Opens a 24-hour vote among the period's best-rated players, once. */
const openVote = async (type, period, matches, candidates, now) => {
    if (candidates.length < 2 || await Poll.exists({ type, week: period })) return null;
    const organizer = await User.findOne({ role: 'organizer' }).select('_id').lean();
    try {
        return await Poll.create({
            createdBy: organizer?._id, title: POLL_CONFIG[type].title, type, week: period, isActive: true, closesAt: new Date(+now + SHOWN_FOR),
            candidates: candidates.map(r => r.playerId),
            candidateStats: candidates.map(r => ({ playerId: r.playerId, avgRating: Math.round(r.score * 10) / 10, goals: r.goals, matches: r.matches })),
            matchesIncluded: matches.map(m => m._id)
        });
    } catch (err) {
        if (err.code === 11000) return null;
        throw err;
    }
};

const announce = (team, vote, { teamTitle, voteTitle, minPlayed }) => {
    if (team) {
        notifyPlayers(team.winners.map(String), { title: `You're in the ${teamTitle} ⭐`, body: 'Your teammates rated you among the best five.', url: '/vote' }, { email: true }).catch(() => {});
    }
    if (vote) {
        const voters = [...playedCounts(vote._matches)].filter(([, n]) => n >= minPlayed).map(([id]) => id);
        notifyPlayers(voters, { title: `${voteTitle}: vote now 🗳️`, body: 'The vote is open for 24 hours.', url: '/vote' }).catch(() => {});
    } else if (team) {
        notifyEveryone({ title: `${teamTitle} ⭐`, body: 'The best five are out.', url: '/vote' }).catch(() => {});
    }
};

/** The week is over (Friday, or its last match was cancelled): final team, and the vote opens. */
export const finishWeek = async (week, now = new Date()) => {
    const { start, end } = weekRange(week);
    const { matches, ratings } = await periodData(start, end);
    if (!matches.length) return { team: null, vote: null };
    const ranked = rankPlayers(matches, ratings);
    const team = await saveTeam('team', week, 'Team of the Week', matches, ranked, now);
    const vote = await openVote('weekly', week, matches, ranked, now);
    if (vote) vote._matches = matches;
    announce(team, vote, { teamTitle: 'Team of the Week', voteTitle: 'Player of the Week', minPlayed: POLL_CONFIG.weekly.minPlayed });
    return { team, vote };
};

/** The month is over: Team of the Month and the Player of the Month vote (6 matches needed for both). */
export const finishMonth = async (month, now = new Date()) => {
    const { start, end } = monthRange(month);
    const { matches, ratings } = await periodData(start, end);
    if (!matches.length) return { team: null, vote: null };
    const ranked = rankPlayers(matches, ratings, { minMatches: MONTH_MIN_MATCHES });
    const team = await saveTeam('teamMonth', month, 'Team of the Month', matches, ranked, now);
    const vote = await openVote('monthly', month, matches, ranked, now);
    if (vote) vote._matches = matches;
    announce(team, vote, { teamTitle: 'Team of the Month', voteTitle: 'Player of the Month', minPlayed: POLL_CONFIG.monthly.minPlayed });
    return { team, vote };
};

/** Ends a vote: the winner is crowned and told. */
export const closeVote = async (poll, now = new Date()) => {
    poll.isActive = false;
    poll.closedAt = now;
    poll.winners = pickWinners(poll, picksFor(poll.type));
    poll.winner = poll.winners[0] ?? null;
    await poll.save();
    if (poll.winners.length) {
        notifyPlayers(poll.winners.map(String), {
            title: `You're the ${poll.title} 🏆`, body: 'Congratulations! Your teammates voted for you. Tap to see your card.', url: '/vote'
        }, { email: true }).catch(() => {});
    }
    return poll;
};

/** For the timer: finishes weeks and months that are due, and closes votes whose 24 hours are up. */
export const runAwards = async (now = new Date()) => {
    let changed = 0;
    // This week once its Friday has come; last week too, in case the server slept through it.
    const thisWeek = weekOf(now);
    const lastWeek = weekOf(new Date(+weekRange(thisWeek).start - DAY));
    for (const week of [lastWeek, thisWeek]) {
        if (now >= weekFinalAt(week) && !(await Poll.exists({ type: { $in: ['team', 'weekly'] }, week }))) {
            const done = await finishWeek(week, now);
            if (done.team || done.vote) changed++;
        }
    }
    const lastMonth = monthOf(new Date(+monthRange(monthOf(now)).start - DAY));
    if (now >= monthRange(lastMonth).finalAt && !(await Poll.exists({ type: { $in: ['teamMonth', 'monthly'] }, week: lastMonth }))) {
        const done = await finishMonth(lastMonth, now);
        if (done.team || done.vote) changed++;
    }
    for (const poll of await Poll.find({ isActive: true, closesAt: { $lte: now } })) {
        await closeVote(poll, now);
        changed++;
    }
    if (changed) {
        broadcast('polls');
        await refreshBadges(now).catch(err => console.error('Badges:', err.message));
    }
    return changed;
};

/** After a match is cancelled: if no match of that week is left to play, the week is over now. */
export const finishWeekIfDone = async (match, now = new Date()) => {
    const week = weekOf(match.kickoff);
    if (week !== weekOf(now)) return null;
    const { start, end } = weekRange(week);
    const left = await Match.exists({ status: 'upcoming', kickoff: { $gte: start, $lt: end } });
    if (left) return null;
    const done = await finishWeek(week, now);
    if (done.team || done.vote) {
        broadcast('polls');
        await refreshBadges(now).catch(err => console.error('Badges:', err.message));
    }
    return done;
};

/**
 * For the organizer: why each player made a team, in plain words. Skills teammates mostly rated
 * above average (never who rated what), goals, Player of the Match, matches played and won.
 */
export const reasonsFor = async (poll) => {
    const matches = await Match.find({ _id: { $in: poll.matchesIncluded } }).select('teamA teamB score stats mvp attendance ratingsFinalized').lean();
    const ratings = await PeerRating.find({ match: { $in: matches.map(m => m._id) }, ...COUNTED }).select('ratee scores levels').lean();
    const played = playedCounts(matches);
    const out = {};
    for (const id of (poll.winners || []).map(String)) {
        const mine = ratings.filter(r => String(r.ratee) === id);
        const skills = ATTRIBUTES.map(a => {
            const v = mine.map(r => answerValue(r, a)).filter(x => x !== null);
            return { skill: a, avg: v.length ? v.reduce((x, y) => x + y, 0) / v.length : 0 };
        }).filter(s => s.avg >= 71).sort((x, y) => y.avg - x.avg).slice(0, 3).map(s => s.skill);
        const wins = matches.filter(m => {
            const a = m.score?.a ?? 0; const b = m.score?.b ?? 0;
            return (m.teamA.map(String).includes(id) && a > b) || (m.teamB.map(String).includes(id) && b > a);
        }).length;
        out[id] = {
            skills,
            goals: matches.reduce((n, m) => n + ((m.stats || []).find(s => String(s.player) === id)?.goals || 0), 0),
            mvp: matches.filter(m => m.ratingsFinalized && String(m.mvp) === id).length,
            played: played.get(id) || 0,
            of: matches.length,
            wins
        };
    }
    return out;
};

/** The period an award covers: a week (Saturday to Friday) or a month. */
export const periodOf = (period) => {
    if (!period) return null;
    if (period.length === 7) { const r = monthRange(period); return { start: r.start, end: r.end, kind: 'month' }; }
    const r = weekRange(period);
    return { start: r.start, end: r.end, kind: 'week' };
};

/** Votes made with the old method (people voted for a Team of the Week). The app picks it now. */
export const removeOldTeamVotes = async () => (await Poll.deleteMany({ type: 'team', auto: { $ne: true } })).deletedCount;

/** On the Vote screen now: open votes, and results from the last 24 hours. Older ones are in History. */
export const shownNow = (now = new Date()) => ({ $or: [{ isActive: true }, { closedAt: { $gte: new Date(+now - SHOWN_FOR) } }] });
export const inHistory = (now = new Date()) => ({ isActive: false, closedAt: { $lt: new Date(+now - SHOWN_FOR) } });
