/**
 * Team of the Week, picked by the app: when a week (Saturday to Friday) is over and its rating
 * rounds have closed, the five best-rated players of that week's matches make the team.
 * It's shown on the Vote screen and never changes anyone's rating.
 */
import Match from '../models/Match.js';
import Poll from '../models/Poll.js';
import PeerRating from '../models/PeerRating.js';
import User from '../models/User.js';
import { rankTeamOfWeek, TEAM_SIZE } from './pollService.js';
import { weekOf } from './ratingService.js';
import { notifyEveryone, notifyPlayers } from './pushService.js';
import { broadcast } from './eventsService.js';

const DAY = 24 * 3600 * 1000;
/** Only weeks that ended lately: switching this on doesn't fill the screen with old teams. */
const LOOK_BACK_DAYS = 10;

/** Picks the team for every week that's ready. Returns how many teams were published. */
export const publishTeamsOfWeek = async (now = new Date()) => {
    const recent = await Match.find({ kickoff: { $gte: new Date(+now - (LOOK_BACK_DAYS + 7) * DAY), $lte: now }, status: { $ne: 'cancelled' } })
        .select('kickoff status teamA teamB stats mvp attendance ratingsFinalized').lean();
    const weeks = new Map();
    for (const m of recent) weeks.set(weekOf(m.kickoff), [...(weeks.get(weekOf(m.kickoff)) || []), m]);

    const thisWeek = weekOf(now);
    let published = 0;
    for (const [week, matches] of weeks) {
        // Ready: the week is over, every match has its result, and every rating round has closed.
        if (week >= thisWeek || !matches.every(m => m.status === 'completed' && m.ratingsFinalized)) continue;
        if (await Poll.exists({ type: 'team', week })) continue;
        const ratings = await PeerRating.find({ match: { $in: matches.map(m => m._id) } }).select('ratee scores').lean();
        const team = rankTeamOfWeek(matches, ratings);
        if (team.length < TEAM_SIZE) continue;
        const organizer = await User.findOne({ role: 'organizer' }).select('_id').lean();
        try {
            await Poll.create({
                createdBy: organizer?._id, title: 'Team of the Week', type: 'team', auto: true, week,
                isActive: false, closedAt: now,
                candidates: team.map(r => r.playerId), winners: team.map(r => r.playerId), winner: team[0].playerId,
                candidateStats: team.map(r => ({ playerId: r.playerId, avgRating: Math.round(r.score * 10) / 10, goals: r.goals, matches: r.matches })),
                matchesIncluded: matches.map(m => m._id)
            });
        } catch (err) {
            if (err.code === 11000) continue; // published by a request running at the same moment
            throw err;
        }
        published++;
        notifyPlayers(team.map(r => r.playerId), { title: "You're in the Team of the Week ⭐", body: 'Your teammates rated you among the best five this week.', url: '/vote' }, { email: true }).catch(() => {});
        notifyEveryone({ title: 'Team of the Week ⭐', body: "This week's best five are out.", url: '/vote' }).catch(() => {});
    }
    if (published) broadcast('polls');
    return published;
};
