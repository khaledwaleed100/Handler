/** Kudos stickers, the payment tick and saved pitches. */
import Match from '../models/Match.js';
import Player from '../models/Player.js';
import Venue from '../models/Venue.js';
import { httpError } from '../utils/httpError.js';
import * as v from '../utils/validate.js';
import { matchView } from '../services/views.js';
import { refreshBadges } from '../services/badgeService.js';
import { keepInInbox } from '../services/pushService.js';
import { broadcast } from '../services/eventsService.js';

/** All positive: there is no way to say anything bad with these. */
export const STICKERS = ['spirit', 'pass', 'worker', 'joker'];
export const KUDOS_PER_MATCH = 2;
const KUDOS_DAYS = 7;

const viewer = (req) => ({ isOrganizer: req.user.role === 'organizer', player: req.player });
const load = async (id) => {
    v.requireId(id, 'match');
    const match = await Match.findById(id);
    if (!match) throw httpError(404, 'Match not found');
    return match;
};
const recount = () => refreshBadges().catch(err => console.error('Medals:', err.message));

// @route PUT /api/matches/:id/kudos  { kudos: [{ to, sticker }] }  — replaces my choice for this match
export const giveKudos = async (req, res) => {
    const match = await load(req.params.id);
    const me = String(req.player?._id);
    const played = new Set([...match.teamA, ...match.teamB].map(String));
    if (!played.has(me)) throw httpError(403, 'Only players of this match can give kudos');
    if (match.status !== 'completed' || Date.now() - new Date(match.kickoff) > KUDOS_DAYS * 86400000) throw httpError(400, 'Kudos for this match are closed');

    const list = Array.isArray(req.body?.kudos) ? req.body.kudos : null;
    if (!list || list.length > KUDOS_PER_MATCH) throw httpError(400, `Pick up to ${KUDOS_PER_MATCH} stickers`);
    const picks = list.map(k => {
        const to = v.requireId(k?.to, 'player');
        if (to === me || !played.has(to)) throw httpError(400, 'Pick a team-mate or opponent who played');
        if (!STICKERS.includes(k.sticker)) throw httpError(400, 'Unknown sticker');
        return { from: req.player._id, to, sticker: k.sticker };
    });
    if (new Set(picks.map(p => p.to)).size !== picks.length) throw httpError(400, 'One sticker for each player');

    const before = new Set((match.kudos || []).filter(k => String(k.from) === me).map(k => String(k.to)));
    await Match.updateOne({ _id: match._id }, { $pull: { kudos: { from: req.player._id } } });
    if (picks.length) await Match.updateOne({ _id: match._id }, { $push: { kudos: { $each: picks } } });
    await recount();
    // Told once per giver and match, without saying who.
    const fresh = picks.filter(p => !before.has(p.to)).map(p => p.to);
    if (fresh.length) {
        const players = await Player.find({ _id: { $in: fresh } }).select('user').lean();
        await keepInInbox(players.map(p => p.user), { title: 'You got kudos 👏', body: `A team-mate sent you a sticker for ${match.place}.`, url: `/matches/${match._id}` });
    }
    broadcast('matches');
    res.json(await matchView(await Match.findById(match._id), viewer(req)));
};

// @route PUT /api/matches/:id/paid  (organizer)  { playerId, paid }
export const setPaid = async (req, res) => {
    const match = await load(req.params.id);
    const playerId = v.requireId(req.body?.playerId, 'player');
    const paid = v.bool(req.body?.paid, 'Paid');
    if (!await Player.exists({ _id: playerId })) throw httpError(404, 'Player not found');
    await Match.updateOne({ _id: match._id }, paid ? { $addToSet: { paid: playerId } } : { $pull: { paid: playerId } });
    await recount();
    broadcast('matches');
    res.json(await matchView(await Match.findById(match._id), viewer(req)));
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
