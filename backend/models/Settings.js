import mongoose from 'mongoose';
import { randomBytes } from 'crypto';

/** Group-wide settings. There is exactly one document (key: 'main'). */
export const newInviteCode = () => randomBytes(9).toString('base64url');

const settingsSchema = new mongoose.Schema({
    key: { type: String, default: 'main', unique: true },
    groupName: { type: String, trim: true, maxlength: 40, default: 'The Handler' },
    inviteCode: { type: String, default: newInviteCode },
    lateGraceMinutes: { type: Number, min: 0, max: 30, default: 5 },
    defaultCapacity: { type: Number, min: 2, max: 22, default: 10 },
    ratingWindowHours: { type: Number, min: 12, max: 168, default: 72 },
    // Day-before and 2-hours-before match reminders, sent without the organizer doing anything.
    autoReminders: { type: Boolean, default: true },
    // Rating rules the stored numbers were calculated with (see ratingService.RULES_VERSION).
    ratingRules: { type: Number, default: 0 },
    // Votes were ignored or restored since the last recalculation.
    // The best player of each skill and where he stands (the marker on the rating bars). Unset: whoever is highest now.
    benchmarks: Object.fromEntries(['pace', 'attack', 'passing', 'defence', 'physical', 'goalkeeping'].map(a => [a, {
        player: { type: mongoose.Schema.Types.ObjectId, ref: 'Player', default: null },
        value: { type: Number, min: 25, max: 95 }
    }])),
    ratingsDirty: { type: Boolean, default: false },
    // The players whose votes were ignored or restored since then: only they jump to their new value.
    ratingsTouched: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Player' }],
    // The last week whose summary was sent to the organizer (its Saturday).
    lastSummaryWeek: { type: String, default: null }
}, { timestamps: true });

const Settings = mongoose.model('Settings', settingsSchema);

export const getSettings = async () =>
    Settings.findOneAndUpdate({ key: 'main' }, { $setOnInsert: { key: 'main' } }, { upsert: true, returnDocument: 'after' });

export default Settings;
