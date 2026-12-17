import mongoose from 'mongoose';

const { ObjectId, Mixed } = mongoose.Schema.Types;

/**
 * Why a player's (hidden) rating moved: one entry per match.
 * Holds averages only, never who rated whom.
 */
const ratingHistorySchema = new mongoose.Schema({
    player: { type: ObjectId, ref: 'Player', required: true },
    // 'level' rows are left over from when the organizer could set a level; the next recalculation deletes them.
    kind: { type: String, enum: ['match', 'level'], required: true },
    match: { type: ObjectId, ref: 'Match', default: null },
    from: { type: Number, required: true },
    to: { type: Number, required: true },
    level: { type: Number, default: null },
    // Rating points (10 = 1.0) each part of this match pushed the player up or down. They add up to the
    // match's whole effect; `limited` says the per-match or weekly limit held part of it back.
    resultEffect: { type: Number, default: 0 },
    skillsEffect: { type: Number, default: 0 },
    attendanceEffect: { type: Number, default: 0 },
    adjustmentEffect: { type: Number, default: 0 },
    // One point towards what the skills say, when the rating was more than 3 away from it.
    catchUpEffect: { type: Number, default: 0 },
    limited: { type: Boolean, default: false },
    // Teammates' average per skill before and after this match, and how many people had rated.
    peer: { type: Mixed, default: null },
    at: { type: Date, default: Date.now }
}, { minimize: false });

ratingHistorySchema.index({ player: 1, at: -1 });
ratingHistorySchema.index({ player: 1, match: 1, kind: 1 });

export default mongoose.model('RatingHistory', ratingHistorySchema);
