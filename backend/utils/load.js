import Match from '../models/Match.js';
import Player from '../models/Player.js';
import { httpError } from './httpError.js';
import { requireId } from './validate.js';

/** Finds a document by an id that came from a request: 400 for a malformed id, 404 when it doesn't exist. */
const loader = (Model, what) => async (id) => {
    requireId(id, what.toLowerCase());
    const doc = await Model.findById(id);
    if (!doc) throw httpError(404, `${what} not found`);
    return doc;
};

export const loadMatch = loader(Match, 'Match');
export const loadPlayer = loader(Player, 'Player');
