import mongoose from 'mongoose';

const { ObjectId, Mixed } = mongoose.Schema.Types;

/** How long something stays in the recycle bin before the database removes it by itself. */
export const TRASH_SECONDS = 2 * 24 * 3600;

/**
 * The recycle bin: a deleted match, kept whole for two days so the organizer can put it back.
 * MongoDB deletes each entry on its own once `deletedAt` is older than TRASH_SECONDS (a TTL index).
 *
 * `original` is the match exactly as stored (including the hidden vote summary), so a restore brings
 * back the same _id and the same data. `related` holds what was deleted along with it.
 */
const trashSchema = new mongoose.Schema({
    kind: { type: String, enum: ['match'], required: true },
    // For the list: enough to recognise it without opening it.
    label: { type: String, default: '' },
    at: { type: Date, default: null },
    status: { type: String, default: '' },
    original: { type: Mixed, required: true },
    related: { peerRatings: { type: [Mixed], default: [] } },
    deletedBy: { type: ObjectId, ref: 'User', default: null },
    deletedAt: { type: Date, default: Date.now }
}, { minimize: false });

trashSchema.index({ deletedAt: 1 }, { expireAfterSeconds: TRASH_SECONDS });
trashSchema.index({ kind: 1, deletedAt: -1 });

export default mongoose.model('Trash', trashSchema);
