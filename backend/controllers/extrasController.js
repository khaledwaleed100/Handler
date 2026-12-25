/** Kudos stickers, the payment tick and saved pitches. */
import Match from '../models/Match.js';
import Player from '../models/Player.js';
import Venue from '../models/Venue.js';
import { httpError } from '../utils/httpError.js';
import * as v from '../utils/validate.js';
import { loadMatch } from '../utils/load.js';
import { viewerOf } from '../middlewares/authMiddleware.js';
import { matchView } from '../services/views.js';
import { refreshBadges } from '../services/badgeService.js';
import { keepInInbox } from '../services/pushService.js';
import { broadcast } from '../services/eventsService.js';

/** All positive: there is no way to say anything bad with these. */
export const STICKERS = ['spirit', 'pass', 'worker', 'joker'];
const KUDOS_DAYS = 7;

const recount = () => refreshBadges().catch(err => console.error('Medals:', err.message));

// @route PUT /api/matches/:id/kudos  { kudos: [{ to, sticker }] }  — replaces my choice for this match
// One of each sticker, each to a different player. Open to everyone who played, ratings switched on or off.
export const giveKudos = async (req, res) => {
    const match = await loadMatch(req.params.id);
    const me = String(req.player?._id);
    const played = new Set([...match.teamA, ...match.teamB].map(String));
    if (!played.has(me)) throw httpError(403, 'Only players of this match can give kudos');
    if (match.status !== 'completed' || Date.now() - new Date(match.kickoff) > KUDOS_DAYS * 86400000) throw httpError(400, 'Kudos for this match are closed');

    const list = Array.isArray(req.body?.kudos) ? req.body.kudos : null;
    if (!list || list.length > STICKERS.length) throw httpError(400, `Pick up to ${STICKERS.length} stickers`);
    const picks = list.map(k => {
        const to = v.requireId(k?.to, 'player');
        if (to === me || !played.has(to)) throw httpError(400, 'Pick a team-mate or opponent who played');
        if (!STICKERS.includes(k.sticker)) throw httpError(400, 'Unknown sticker');
        return { from: req.player._id, to, sticker: k.sticker };
    });
    if (new Set(picks.map(p => p.to)).size !== picks.length) throw httpError(400, 'One sticker for each player');
    if (new Set(picks.map(p => p.sticker)).size !== picks.length) throw httpError(400, 'Each sticker can be given once');

    const before = new Set((match.kudos || []).filter(k => String(k.from) === me).map(k => String(k.to)));
    await Match.updateOne({ _id: match._id }, { $pull: { kudos: { from: req.player._id } } });
    if (picks.length) await Match.updateOne({ _id: match._id }, { $push: { kudos: { $each: picks } } });
    await recount();
    // Told once per giver and match, without saying who.
    const fresh = picks.filter(p => !before.has(p.to)).map(p => p.to);
    if (fresh.length) {
        const players = await Player.find({ _id: { $in: fresh } }).select('user').lean();
        await keepInInbox(players.map(p => p.user), { key: 'kudos', vars: { place: match.place }, url: `/matches/${match._id}` });
    }
    broadcast('matches');
    res.json(await matchView(await Match.findById(match._id), viewerOf(req)));
};

// @route PUT /api/matches/:id/paid  (organizer)  { playerId, paid }
export const setPaid = async (req, res) => {
    const match = await loadMatch(req.params.id);
    const playerId = v.requireId(req.body?.playerId, 'player');
    const paid = v.bool(req.body?.paid, 'Paid');
    if (!await Player.exists({ _id: playerId })) throw httpError(404, 'Player not found');
    await Match.updateOne({ _id: match._id }, paid ? { $addToSet: { paid: playerId } } : { $pull: { paid: playerId } });
    await recount();
    broadcast('matches');
    res.json(await matchView(await Match.findById(match._id), viewerOf(req)));
};

// @route GET /api/organizer/venues  — saved pitches, last used first
export const listVenues = async (req, res) => {
    res.json(await Venue.find().sort({ lastUsedAt: -1 }).limit(50).select('name mapUrl').lean());
};

// @route DELETE /api/organizer/venues/:id
export const removeVenue = async (req, res) => {
    v.requireId(req.params.id, 'pitch');
    await Venue.deleteOne({ _id: req.params.id });
    res.json({ ok: true });
};
