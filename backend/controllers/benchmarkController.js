import Player, { ATTRIBUTES } from '../models/Player.js';
import Settings from '../models/Settings.js';
import { httpError } from '../utils/httpError.js';
import * as v from '../utils/validate.js';
import { benchmarksView } from '../services/benchmarkService.js';

// @route GET /api/organizer/benchmarks  — the best player of each skill, as voters see him (the marker on the bars)
export const getBenchmarks = async (req, res) => res.json(await benchmarksView());

// @route PUT /api/organizer/benchmarks  { pace?: { player, value }, ... }  — set the marker for some skills
export const setBenchmarks = async (req, res) => {
    const set = {};
    for (const a of ATTRIBUTES) {
        const b = req.body?.[a];
        if (b === undefined) continue;
        const playerId = v.requireId(b?.player, 'player');
        // $eq: whatever arrives is compared as a plain value, never read as a query.
        if (!await Player.exists({ _id: { $eq: playerId } })) throw httpError(404, 'Player not found');
        set[`benchmarks.${a}`] = { player: playerId, value: v.int(b.value, { min: 25, max: 95, field: `${a} value`, required: true }) };
    }
    if (!Object.keys(set).length) throw httpError(400, 'Nothing to set');
    await Settings.updateOne({ key: 'main' }, { $set: set }, { upsert: true });
    res.json(await benchmarksView());
};
