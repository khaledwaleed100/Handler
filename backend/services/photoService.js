/**
 * Player photos live in our own storage (Cloudinary) as 400×400 WebP.
 * Photos that came with a Google account are copied there too, so they load reliably and
 * can be drawn onto shared cards.
 */
import { v2 as cloudinary } from 'cloudinary';
import Player from '../models/Player.js';

export const AVATAR_UPLOAD = {
    folder: 'five-a-side/avatars',
    transformation: [{ width: 400, height: 400, crop: 'fill', gravity: 'face' }],
    format: 'webp'
};

const GOOGLE_PHOTO = /^https:\/\/lh\d\.googleusercontent\.com\//;
const BATCH = 5;

const uploadFromUrl = (url) => cloudinary.uploader.upload(url.replace(/=s\d+(-c)?$/, '=s400-c'), AVATAR_UPLOAD);

/** Copies a few Google photos each time it runs. Returns how many were moved. */
export const importGooglePhotos = async (upload) => {
    if (!upload && !process.env.CLOUDINARY_CLOUD_NAME) return 0;
    const players = await Player.find({ avatarUrl: GOOGLE_PHOTO }).limit(BATCH);
    let moved = 0;
    for (const player of players) {
        try {
            const result = await (upload || uploadFromUrl)(player.avatarUrl);
            // Only if the photo hasn't been changed in the meantime.
            const res = await Player.updateOne({ _id: player._id, avatarUrl: player.avatarUrl },
                { $set: { avatarUrl: result.secure_url, avatarPublicId: result.public_id } });
            moved += res.modifiedCount;
        } catch (err) {
            console.error('Google photo import failed:', err.message);
        }
    }
    return moved;
};
