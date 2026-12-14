import { httpError } from '../utils/httpError.js';
import { isOrganizer } from '../middlewares/authMiddleware.js';
import { weekOf } from '../services/ratingService.js';
import { teamOfPastWeek, teamOfWeek } from '../services/teamOfWeekService.js';

// @route GET /api/team-of-week?week=2026-12-05  — the week's best five (default: this week, live)
export const getTeamOfWeek = async (req, res) => {
    const current = weekOf(new Date());
    const week = req.query.week || current;
    if (typeof week !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(week) || Number.isNaN(new Date(week).getTime())) throw httpError(400, 'Invalid week');
    if (week > current) throw httpError(400, 'That week has not started');
    // The team is ranked by ratings, so someone who hid ratings doesn't get to see the order either.
    if (req.player?.ratingsHidden && !isOrganizer(req)) return res.json({ week, hidden: true, live: false, final: false, players: [], weeks: [] });
    const viewer = { player: req.player, isOrganizer: isOrganizer(req) };
    res.json(week === current ? await teamOfWeek(week, viewer) : await teamOfPastWeek(week, viewer));
};
