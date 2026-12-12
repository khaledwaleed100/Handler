import mongoose from 'mongoose';

/**
 * The football side of a member: position, ratings, stats.
 *
 * Nothing here is typed in by the organizer any more. Every number is
 * calculated by services/standingsService.js from three sources:
 *   - selfRating: what the player said about themselves at sign-up (fades out)
 *   - peer:       anonymous ratings from people they played with
 *   - elo:        results (wins / losses / goal difference), which can't be gamed
 */
export const ATTRIBUTES = ['pace', 'attack', 'passing', 'defence', 'physical', 'goalkeeping'];
export const POSITIONS = ['GK', 'DEF', 'MID', 'FWD'];
export const ADJUSTMENT_REASONS = ['injury_return', 'new_player', 'plays_differently'];

const attr = { type: Number, min: 1, max: 99 };
const attributesSchema = new mongoose.Schema(
    Object.fromEntries(ATTRIBUTES.map(a => [a, { ...attr, default: 60 }])),
    { _id: false }
);
const peerAttributesSchema = new mongoose.Schema(
    Object.fromEntries(ATTRIBUTES.map(a => [a, { ...attr, default: null }])),
    { _id: false }
);

const playerSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    name: { type: String, required: true, trim: true, maxlength: 40 },
    position: { type: String, enum: POSITIONS, required: true },
    avatarUrl: { type: String, default: null },
    avatarPublicId: { type: String, default: null },

    selfRating: { type: attributesSchema, default: () => ({}) },

    // Peer ratings, aggregated. Only filled from matches whose rating window closed.
    peer: {
        attrs: { type: peerAttributesSchema, default: () => ({}) },
        raterCount: { type: Number, default: 0 },
        // Different people who rated them in goal (decides the Keeper crest).
        gkRaters: { type: Number, default: 0 },
        gkAverage: { type: Number, default: null }
    },

    elo: { type: Number, default: 1000 },

    // What everyone sees. Moves at most a few points per match (see standingsService).
    attrs: { type: attributesSchema, default: () => ({}) },
    overall: { type: Number, default: 60 },
    provisional: { type: Boolean, default: true },

    // The organizer can lock a player to a level (1-5); it holds until released.
    lockedLevel: { type: Number, min: 1, max: 5, default: null },
    // Where the rating stood when the latest match was first counted (one step per match).
    // ...and where it stood when that week began (`week` is its Saturday), for the weekly limit on falls.
    ratingAnchor: { key: { type: String, default: null }, base: Number, week: String, weekBase: Number, peer: mongoose.Schema.Types.Mixed },
    rising: { type: Boolean, default: false },
    // Best level reached this calendar year. It's what the player sees, so it never goes down.
    bestLevel: { year: Number, level: Number, tier: Number },
    // Badges earned for good (see services/badgeService.js): tier 1-3 is bronze, silver, gold.
    earned: [{ key: String, tier: Number, n: Number, at: Date, _id: false }],
    // Set after the first count, so badges from before the feature existed don't each send a notification.
    badgesCounted: { type: Boolean, default: false },
    // Matches in a row: group matches played since joining, and matches without a loss (with bests).
    streaks: { attendance: { type: Number, default: 0 }, bestAttendance: { type: Number, default: 0 }, unbeaten: { type: Number, default: 0 }, bestUnbeaten: { type: Number, default: 0 } },

    // Older organizer corrections (-5..+5), fading out over 5 matches.
    adjustment: {
        value: { type: Number, min: -5, max: 5, default: 0 },
        reason: { type: String, enum: [...ADJUSTMENT_REASONS, null], default: null },
        setAt: { type: Date, default: null },
        matchesAtSet: { type: Number, default: 0 }
    },
    adjustmentLog: [{
        value: Number,
        reason: { type: String, enum: ADJUSTMENT_REASONS },
        at: { type: Date, default: Date.now }
    }],

    stats: {
        matches: { type: Number, default: 0 },
        wins: { type: Number, default: 0 },
        draws: { type: Number, default: 0 },
        losses: { type: Number, default: 0 },
        goals: { type: Number, default: 0 },
        mvp: { type: Number, default: 0 }
    },
    form: [{ type: String, enum: ['W', 'D', 'L'] }],

    reliability: {
        onTime: { type: Number, default: 0 },
        late: { type: Number, default: 0 },
        noShow: { type: Number, default: 0 },
        lateDrop: { type: Number, default: 0 }
    },

    // "Several different people aren't enjoying games with this player."
    // Organizer-only, never exposed to members.
    concernFlag: { type: Boolean, default: false },
    // Turned off by the player: they see nobody's ratings and nobody sees theirs.
    ratingsHidden: { type: Boolean, default: false }
}, { timestamps: true });

const Player = mongoose.model('Player', playerSchema);

export default Player;
