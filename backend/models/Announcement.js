import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

/**
 * "What's new": a message from the organizer to everyone (shown on Home), usually explaining an upgrade.
 * Optional Arabic text. `seenBy` records who has had it on screen, for the organizer only.
 */
const announcementSchema = new mongoose.Schema({
    title: { type: String, required: true, trim: true, maxlength: 80 },
    body: { type: String, required: true, trim: true, maxlength: 1500 },
    titleAr: { type: String, trim: true, maxlength: 80, default: '' },
    bodyAr: { type: String, trim: true, maxlength: 1500, default: '' },
    createdBy: { type: ObjectId, ref: 'User', required: true },
    pushed: { type: Boolean, default: false },
    emailed: { type: Boolean, default: false },
    seenBy: [{ player: { type: ObjectId, ref: 'Player' }, at: { type: Date, default: Date.now }, _id: false }],
    lastRemindedAt: Date
}, { timestamps: true });

announcementSchema.index({ createdAt: -1 });

export default mongoose.model('Announcement', announcementSchema);
