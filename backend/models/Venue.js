import mongoose from 'mongoose';

/** A pitch the group has played at, kept so it can be picked again with its map link. */
const venueSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, maxlength: 80 },
    // The name in lower case: "City Arena" and "city arena" are one pitch.
    key: { type: String, required: true, unique: true },
    mapUrl: { type: String, trim: true, maxlength: 500, default: '' },
    lastUsedAt: { type: Date, default: Date.now }
});

/** Remembers a match's place. A new map link replaces the old one; no link keeps it. */
venueSchema.statics.remember = function (place, mapUrl) {
    return this.updateOne(
        { key: place.trim().toLowerCase() },
        { $set: { lastUsedAt: new Date(), ...(mapUrl ? { mapUrl } : {}) }, $setOnInsert: { name: place.trim() } },
        { upsert: true }
    );
};

export default mongoose.model('Venue', venueSchema);
