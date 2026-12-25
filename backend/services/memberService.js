/** Creating and removing a member: the account, the player profile and everything that points at them. */
import { v2 as cloudinary } from 'cloudinary';
import Feedback from '../models/Feedback.js';
import Match from '../models/Match.js';
import Notification from '../models/Notification.js';
import PeerRating from '../models/PeerRating.js';
import Player from '../models/Player.js';
import Preference from '../models/Preference.js';
import RatingHistory from '../models/RatingHistory.js';
import User from '../models/User.js';
import { httpError } from '../utils/httpError.js';
import * as v from '../utils/validate.js';
import { GK_START } from './ratingService.js';
import { recomputeStandings } from './standingsService.js';

/** The sign-up answers every new member gives, checked. `name` is undefined when it was left empty and isn't required. */
export const readSignUp = (body, { nameRequired = true } = {}) => {
    if (body.consent !== true) throw httpError(400, 'Please agree to share your contact details with the organizer');
    return {
        name: v.str(body.name, { min: 2, max: 40, field: 'Name', required: nameRequired }),
        phone: v.phone(body.phone, true),
        position: v.position(body.position, true),
        selfRating: v.selfRating(body.selfRating ?? {}),
        lang: body.lang === 'ar' ? 'ar' : 'en'
    };
};

/** Saves the new account with its player profile: both, or neither. */
export const createMember = async (user, { name, phone, position, selfRating, lang }, { avatarUrl } = {}) => {
    user.set({ name, phone, contactConsentAt: new Date(), preferences: { lang } });
    await user.save();
    try {
        await Player.create({ user: user._id, name, position, selfRating, attrs: { ...selfRating, goalkeeping: GK_START }, avatarUrl });
    } catch (err) {
        await user.deleteOne();
        throw err;
    }
    await recomputeStandings();
    return Player.findOne({ user: user._id });
};

/**
 * Removes a member for good: account, profile, photo, preferences and every rating given or received.
 * Past match results stay (they belong to everyone), shown as "Former player".
 */
export const deleteMember = async (userId, player) => {
    if (player) {
        if (player.avatarPublicId) cloudinary.uploader.destroy(player.avatarPublicId).catch(() => {});
        await Promise.all([
            PeerRating.deleteMany({ $or: [{ rater: player._id }, { ratee: player._id }] }),
            RatingHistory.deleteMany({ player: player._id }),
            Preference.deleteOne({ player: player._id }),
            Preference.updateMany({}, { $pull: { with: player._id, avoid: player._id } }),
            Match.updateMany({ status: 'upcoming' }, { $pull: { rsvps: { player: player._id }, teamA: player._id, teamB: player._id } }),
            User.updateMany({}, { $pull: { favoritePlayers: player._id } })
        ]);
        await player.deleteOne();
    }
    await Promise.all([Feedback.deleteMany({ userId }), Notification.deleteMany({ user: userId })]);
    await User.deleteOne({ _id: userId });
    await recomputeStandings();
};
