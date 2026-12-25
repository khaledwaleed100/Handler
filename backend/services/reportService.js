/**
 * The organizer's "why did this player go up or down" report.
 *
 * Changes recorded since this feature arrived are exact. Older matches only list what is
 * known (result, goals, Player of the Match), because earlier ratings weren't stored.
 */
import Match from '../models/Match.js';
import RatingHistory from '../models/RatingHistory.js';
import { levelOf } from './ratingService.js';
import { resultLine } from './views.js';

/** Peer averages are shown only once enough people have rated that nobody can be singled out. */
const peerChanges = (peer) => {
    // At least 3 people answered in that match, so no single person's answer shows.
    if (!peer || (peer.raters || 0) < 3) return null;
    const changes = Object.entries(peer.after || {})
        .map(([skill, to]) => ({ skill, from: peer.before?.[skill] ?? null, to }))
        .filter(c => c.to !== null && c.from !== c.to);
    return { raters: peer.raters, softened: peer.softened || 0, score: peer.score ?? null, changes };
};

export const playerReport = async (player) => {
    const id = String(player._id);
    const [matches, history] = await Promise.all([
        Match.find({ status: 'completed', $or: [{ teamA: player._id }, { teamB: player._id }] })
            .sort({ kickoff: -1 }).select('place kickoff teamA score stats mvp ratingsFinalized').lean(),
        RatingHistory.find({ player: player._id }).sort({ at: -1 }).lean()
    ]);

    const byMatch = new Map(matches.map(m => [String(m._id), m]));
    const recorded = new Set();
    const entries = [];
    for (const h of history) {
        // Levels the organizer set by hand, before levels became automatic, no longer change anything.
        if (h.kind === 'level') continue;
        const m = byMatch.get(String(h.match));
        if (!m) continue;
        recorded.add(String(h.match));
        entries.push({ kind: 'match', at: m.kickoff, from: h.from, to: h.to, resultEffect: h.resultEffect,
            effects: { result: h.resultEffect || 0, skills: h.skillsEffect || 0, attendance: h.attendanceEffect || 0, adjustment: h.adjustmentEffect || 0, catchUp: h.catchUpEffect || 0 },
            limited: !!h.limited, peer: peerChanges(h.peer), ...resultLine(m, id) });
    }
    // Matches played before changes were recorded.
    for (const m of matches) if (!recorded.has(String(m._id))) entries.push({ kind: 'earlier', at: m.kickoff, ...resultLine(m, id) });
    entries.sort((a, b) => new Date(b.at) - new Date(a.at));

    return {
        player: {
            _id: id, name: player.name, position: player.position, avatarUrl: player.avatarUrl,
            overall: player.overall, level: levelOf(player.overall),
            stats: player.stats, attrs: player.attrs
        },
        entries
    };
};
