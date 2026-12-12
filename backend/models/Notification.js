import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

/** What the app has told one person, kept so they can read it again. Gone after six months. */
const notificationSchema = new mongoose.Schema({
    user: { type: ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, maxlength: 200 },
    body: { type: String, default: '', maxlength: 2000 },
    url: { type: String, default: '', maxlength: 300 },
    read: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now, expires: 180 * 24 * 3600 }
});

notificationSchema.index({ user: 1, createdAt: -1 });

export default mongoose.model('Notification', notificationSchema);
