/**
 * The recycle bin for matches (see models/Trash.js).
 *
 * trashMatch: copies a match (and the votes still waiting on it) into the bin, then removes it for real.
 * restoreMatch: puts it back with the same id. Ratings are replayed from the matches, so a restored
 * completed match counts again the next moment.
 */
import Match from '../models/Match.js';
import Player from '../models/Player.js';
import PeerRating from '../models/PeerRating.js';
import RatingHistory from '../models/RatingHistory.js';
import Trash from '../models/Trash.js';
import { httpError } from '../utils/httpError.js';
import { recomputeStandings } from './standingsService.js';

/** Moves a match to the bin. Returns true when it was a completed match (ratings need recalculating). */
export const trashMatch = async (matchId, deletedBy = null) => {
    // peerSummary is hidden by default; without it a restored match would lose what its votes said.
    const match = await Match.findById(matchId).select('+peerSummary').lean();
    if (!match) throw httpError(404, 'Match not found');
    const peerRatings = await PeerRating.find({ match: match._id }).lean();
    await Trash.create({
        kind: 'match',
        label: match.place,
        at: match.kickoff,
        status: match.status,
        original: match,
        related: { peerRatings },
        deletedBy
    });
    await PeerRating.deleteMany({ match: match._id });
    await RatingHistory.deleteMany({ match: match._id });
    await Match.deleteOne({ _id: match._id });
    return match.status === 'completed';
};

/** What the organizer sees: newest first, with how long each has left. */
export const listTrash = async () => {
    const items = await Trash.find({ kind: 'match' }).sort({ deletedAt: -1 }).select('kind label at status deletedAt').lean();
    return items.map(t => ({ _id: String(t._id), kind: t.kind, label: t.label, at: t.at, status: t.status, deletedAt: t.deletedAt }));
};

/** Puts a match back. Players who left the group since are taken out of its lists. */
export const restoreMatch = async (trashId) => {
    const item = await Trash.findOne({ _id: trashId, kind: 'match' }).lean();
    if (!item) throw httpError(404, 'Not found. It may have been in the bin for more than two days.');
    const original = item.original;
    if (await Match.exists({ _id: original._id })) throw httpError(409, 'This match already exists');

    const ids = new Set([
        ...(original.teamA || []), ...(original.teamB || []), ...(original.rsvps || []).map(r => r.player),
        ...(original.attendance || []).map(a => a.player), ...(original.stats || []).map(s => s.player)
    ].map(String));
    const alive = new Set((await Player.find({ _id: { $in: [...ids] } }).select('_id').lean()).map(p => String(p._id)));
    const keep = (id) => alive.has(String(id));
    const restored = {
        ...original,
        teamA: (original.teamA || []).filter(keep),
        teamB: (original.teamB || []).filter(keep),
        rsvps: (original.rsvps || []).filter(r => keep(r.player)),
        attendance: (original.attendance || []).filter(a => keep(a.player)),
        stats: (original.stats || []).filter(s => keep(s.player))
    };
    // Straight into the collection: the match goes back exactly as it was stored.
    await Match.collection.insertOne(restored);
    const votes = (item.related?.peerRatings || []).filter(r => keep(r.rater) && keep(r.ratee));
    if (votes.length) await PeerRating.collection.insertMany(votes);
    await Trash.deleteOne({ _id: item._id });
    if (restored.status === 'completed') await recomputeStandings();
    return { _id: String(restored._id), place: restored.place, status: restored.status };
};
