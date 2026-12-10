import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

/**
 * One player's rating of another after a match.
 * Other players never see who rated whom. The organizer does (and tells everyone so), so he can
 * ignore a vote he doesn't trust. An ignored vote stays stored but is left out of every calculation
 * (see COUNTED); restoring it brings it back. Votes about the organizer himself can't be ignored.
 */
const score = { type: Number, min: 1, max: 5 };
const bar = { type: Number, min: 25, max: 95 };

const peerRatingSchema = new mongoose.Schema({
    match: { type: ObjectId, ref: 'Match', required: true },
    rater: { type: ObjectId, ref: 'Player', required: true },
    ratee: { type: ObjectId, ref: 'Player', required: true },
    scores: {
        pace: score,
        attack: score,
        passing: score,
        defence: score,
        physical: score,
        goalkeeping: score
    },
    // Bar votes: where the voter put each bar (25-95), and where the bar stood when they voted.
    levels: { pace: bar, attack: bar, passing: bar, defence: bar, physical: bar, goalkeeping: bar },
    from: { pace: bar, attack: bar, passing: bar, defence: bar, physical: bar, goalkeeping: bar },
    playAgain: { type: Boolean, default: true },
    ignored: { by: { type: ObjectId, ref: 'User' }, at: Date, reason: { type: String, trim: true, maxlength: 200 } }
}, { timestamps: true });

peerRatingSchema.index({ match: 1, rater: 1, ratee: 1 }, { unique: true });
peerRatingSchema.index({ ratee: 1, createdAt: -1 });

/** Add to every query that feeds ratings into a result: votes the organizer ignored are left out. */
export const COUNTED = { 'ignored.at': { $exists: false } };

export default mongoose.model('PeerRating', peerRatingSchema);
