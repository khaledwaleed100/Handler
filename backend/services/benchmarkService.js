/**
 * The "best player" marker on each rating bar: for every skill, who is the best in the group and where
 * they stand. The organizer sets them by hand; a skill he hasn't set uses whoever is highest right now.
 * Voters see the marker (never a number); the organizer sees and edits the number.
 */
import Player, { ATTRIBUTES } from '../models/Player.js';
import Settings from '../models/Settings.js';
import { BAR_MAX, BAR_MIN, NEUTRAL } from './ratingService.js';

const clampBar = (n) => Math.max(BAR_MIN, Math.min(BAR_MAX, Math.round(n)));
export const barOf = (attrs, skill) => clampBar(attrs?.[skill] ?? NEUTRAL);
const person = (p) => ({ _id: String(p._id), name: p.name, avatarUrl: p.avatarUrl || null });

/** { pace: { player: { _id, name, avatarUrl } | null, value, auto }, ... } */
export const benchmarksView = async () => {
    const [settings, players] = await Promise.all([
        Settings.findOne({ key: 'main' }).select('benchmarks').lean(),
        Player.find().select('name avatarUrl attrs').lean()
    ]);
    const byId = new Map(players.map(p => [String(p._id), p]));
    const out = {};
    for (const a of ATTRIBUTES) {
        const set = settings?.benchmarks?.[a];
        const chosen = set?.player ? byId.get(String(set.player)) : null;
        if (chosen && Number.isFinite(set.value)) { out[a] = { player: person(chosen), value: clampBar(set.value), auto: false }; continue; }
        const best = [...players].filter(p => Number.isFinite(p.attrs?.[a])).sort((x, y) => y.attrs[a] - x.attrs[a])[0];
        out[a] = best ? { player: person(best), value: barOf(best.attrs, a), auto: true } : { player: null, value: 90, auto: true };
    }
    return out;
};
