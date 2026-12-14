import Notification from '../models/Notification.js';
import { medalProgress } from '../services/badgeService.js';
import RatingHistory from '../models/RatingHistory.js';
import { AVATAR_UPLOAD } from '../services/photoService.js';
import { isOrganizer } from '../middlewares/authMiddleware.js';
import { v2 as cloudinary } from 'cloudinary';
import multer from 'multer';
import User from '../models/User.js';
import Player from '../models/Player.js';
import Match from '../models/Match.js';
import PeerRating from '../models/PeerRating.js';
import Preference, { MAX_AVOID, MAX_WITH } from '../models/Preference.js';
import Feedback from '../models/Feedback.js';
import { httpError } from '../utils/httpError.js';
import * as v from '../utils/validate.js';
import { RATING_CHANGES_PER_MONTH, meView, publicPlayer, thisMonth , seesNumbers } from '../services/views.js';
import { DUO_MIN_TOGETHER, pairs } from '../services/leadersService.js';
import { recomputeStandings } from '../services/standingsService.js';
import { publicKey } from '../services/pushService.js';

cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
});

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const avatarUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 3 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => {
        if (ALLOWED_IMAGE_TYPES.includes(file.mimetype)) cb(null, true);
        else cb(httpError(400, 'Photo must be JPG, PNG or WebP'));
    }
});

/** Checks the file really is an image by its first bytes, not just its declared type. */
const looksLikeImage = (buf) => {
    if (!buf || buf.length < 12) return false;
    const jpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    const png = buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const webp = buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
    return jpg || png || webp;
};

const requirePlayer = (req) => {
    if (!req.player) throw httpError(404, 'Player profile not found');
    return req.player;
};

// @route GET /api/me
export const getMe = async (req, res) => {
    res.json({ ...(await meView(req.user, req.player)), pushKey: publicKey() });
};

// @route PUT /api/me  { name, phone, position, selfRating, lang, theme }
export const updateMe = async (req, res) => {
    const b = req.body || {};
    const player = requirePlayer(req);
    const user = req.user;

    const name = v.str(b.name, { min: 2, max: 40, field: 'Name' });
    const phone = v.phone(b.phone);
    const position = v.position(b.position);
    if (b.selfRating !== undefined) throw httpError(403, 'Your self-rating was set when you joined and can\'t be changed');

    if (name) { user.name = name; player.name = name; }
    if (phone !== undefined) user.phone = phone;
    if (position) player.position = position; // where they like to play: used to balance teams
    if (b.lang !== undefined) {
        if (!['en', 'ar'].includes(b.lang)) throw httpError(400, 'Invalid language');
        user.preferences.lang = b.lang;
    }
    if (b.emailNotifications !== undefined) user.preferences.emailNotifications = v.bool(b.emailNotifications, 'Emails');
    if (b.theme !== undefined) {
        if (!['light', 'dark'].includes(b.theme)) throw httpError(400, 'Invalid theme');
        user.preferences.theme = b.theme;
    }

    await user.save();
    await player.save();
    res.json(await meView(user, await Player.findById(player._id)));
};

// @route PUT /api/me/figure  { figure?: {...choices} | null, show?: boolean }
// The 3D avatar: save its choices (null removes it), and whether it replaces the photo on the card.
export const setFigure = async (req, res) => {
    const player = requirePlayer(req);
    const b = req.body || {};
    if (b.figure === undefined && b.show === undefined) throw httpError(400, 'Nothing to change');
    const $set = {};
    if (b.figure !== undefined) $set.figure = v.figure(b.figure);
    if (b.show !== undefined) $set.showFigure = v.bool(b.show, 'Show avatar');
    await Player.updateOne({ _id: player._id }, { $set });
    res.json(await meView(req.user, await Player.findById(player._id)));
};

// @route PUT /api/me/ratings-visibility  { show: boolean }
export const setRatingVisibility = async (req, res) => {
    const player = requirePlayer(req);
    const show = v.bool(req.body?.show, 'Show ratings');
    if (show === !!player.ratingsHidden) {
        const month = thisMonth();
        // Counted and checked in one step, so two quick taps can't slip past the limit.
        const counted = await User.updateOne({ _id: req.user._id, 'ratingToggles.month': month, 'ratingToggles.count': { $lt: RATING_CHANGES_PER_MONTH } }, { $inc: { 'ratingToggles.count': 1 } });
        if (!counted.modifiedCount) {
            const fresh = await User.updateOne({ _id: req.user._id, 'ratingToggles.month': { $ne: month } }, { $set: { ratingToggles: { month, count: 1 } } });
            if (!fresh.modifiedCount) throw httpError(403, 'You used your 3 changes this month. You can change it again next month.');
        }
        await Player.updateOne({ _id: player._id }, { $set: { ratingsHidden: !show } });
    }
    res.json(await meView(await User.findById(req.user._id), await Player.findById(player._id)));
};

// @route PUT /api/me/password  { currentPassword, newPassword }
export const changePassword = async (req, res) => {
    const user = await User.findById(req.user._id).select('+passwordHash');
    // People who joined with Google can add a password without a current one.
    if (user.hasPassword && !(await user.matchPassword(req.body?.currentPassword))) throw httpError(400, 'Current password is wrong');
    await user.setPassword(v.password(req.body?.newPassword));
    // Every session ends, this one included: whoever had the old password (or a copied cookie) is out.
    user.refreshTokenHashes = [];
    user.refreshHistory = [];
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();
    res.clearCookie('refreshToken', { path: '/api/auth' });
    res.json({ ok: true });
};

// @route POST /api/me/avatar  (multipart, field "avatar")
export const uploadAvatar = async (req, res) => {
    const player = requirePlayer(req);
    if (!req.file) throw httpError(400, 'No photo uploaded');
    if (!looksLikeImage(req.file.buffer)) throw httpError(400, 'That file is not a photo');
    if (!process.env.CLOUDINARY_CLOUD_NAME) throw httpError(503, 'Photo uploads are not set up yet');

    const result = await new Promise((resolve, reject) => {
        cloudinary.uploader.upload_stream({
            ...AVATAR_UPLOAD
        }, (err, r) => (err ? reject(err) : resolve(r))).end(req.file.buffer);
    });

    const oldId = player.avatarPublicId;
    player.avatarUrl = result.secure_url;
    player.avatarPublicId = result.public_id;
    await player.save();
    if (oldId) cloudinary.uploader.destroy(oldId).catch(() => {});
    res.json({ avatarUrl: player.avatarUrl });
};

// @route PUT /api/me/aliases/:playerId  { alias }  — my private nickname for someone ('' removes it)
export const setAlias = async (req, res) => {
    const playerId = v.requireId(req.params.playerId, 'player');
    if (!(await Player.exists({ _id: playerId }))) throw httpError(404, 'Player not found');
    const alias = v.str(req.body?.alias, { max: 40, field: 'Nickname' }) || '';
    if (alias) req.user.set(`aliases.${playerId}`, alias);
    else req.user.aliases?.delete(playerId);
    await req.user.save();
    res.json(Object.fromEntries(req.user.aliases || []));
};

// @route GET /api/me/preferences  — only the owner can ever read these
export const getPreferences = async (req, res) => {
    const player = requirePlayer(req);
    const pref = await Preference.findOne({ player: player._id }).lean();
    res.json({ with: (pref?.with || []).map(String), avoid: (pref?.avoid || []).map(String), maxWith: MAX_WITH, maxAvoid: MAX_AVOID });
};

// @route PUT /api/me/preferences  { with: [ids], avoid: [ids] }
export const setPreferences = async (req, res) => {
    const player = requirePlayer(req);
    const withIds = v.idList(req.body?.with ?? [], { max: MAX_WITH, field: 'Play with' });
    const avoidIds = v.idList(req.body?.avoid ?? [], { max: MAX_AVOID, field: 'Prefer not' });
    const me = String(player._id);

    if (withIds.includes(me) || avoidIds.includes(me)) throw httpError(400, 'You cannot pick yourself');
    if (withIds.some(id => avoidIds.includes(id))) throw httpError(400, 'Someone cannot be in both lists');
    const all = [...withIds, ...avoidIds];
    if (all.length && (await Player.countDocuments({ _id: { $in: all } })) !== all.length) {
        throw httpError(400, 'Unknown player');
    }

    await Preference.findOneAndUpdate(
        { player: player._id },
        { with: withIds, avoid: avoidIds },
        { upsert: true }
    );
    res.json({ with: withIds, avoid: avoidIds, maxWith: MAX_WITH, maxAvoid: MAX_AVOID });
};

// @route GET /api/me/attendance  — my punctuality record, newest first
export const getMyAttendance = async (req, res) => {
    const player = requirePlayer(req);
    const matches = await Match.find({ 'attendance.player': player._id })
        .sort({ kickoff: -1 }).limit(300).select('place kickoff attendance status').lean();
    res.json(matches.map(m => {
        const a = m.attendance.find(x => String(x.player) === String(player._id));
        return {
            matchId: String(m._id),
            place: m.place,
            kickoff: m.kickoff,
            state: a.state,
            arrivedAt: a.arrivedAt,
            minutesLate: a.minutesLate,
            dispute: a.dispute,
            canDispute: a.state !== 'on_time' && a.dispute.state === 'none' &&
                Date.now() - new Date(m.kickoff) < 48 * 3600 * 1000
        };
    }));
};

/** Shortest feedback or punctuality note: enough to say what happened. */
const MIN_TEXT = 10;

// @route POST /api/me/attendance/:matchId/dispute  { note }
export const disputeAttendance = async (req, res) => {
    const player = requirePlayer(req);
    v.requireId(req.params.matchId, 'match');
    const note = v.str(req.body?.note, { min: MIN_TEXT, max: 300, field: 'Your note', required: true });

    const match = await Match.findById(req.params.matchId);
    const entry = match?.attendance.find(a => String(a.player) === String(player._id));
    if (!entry) throw httpError(404, 'Nothing to dispute');
    if (entry.state === 'on_time') throw httpError(400, 'You were marked on time');
    if (entry.dispute.state !== 'none') throw httpError(400, 'You already asked about this match');
    if (Date.now() - new Date(match.kickoff) > 48 * 3600 * 1000) throw httpError(400, 'Disputes are open for 48 hours after the match');

    entry.dispute = { state: 'pending', note, at: new Date() };
    await match.save();
    res.json({ ok: true });
};

// @route GET /api/me/notifications  — my updates inbox
export const getInbox = async (req, res) => {
    const [items, unread] = await Promise.all([
        Notification.find({ user: req.user._id }).sort({ createdAt: -1, _id: -1 }).limit(50).select('title body url read createdAt').lean(),
        Notification.countDocuments({ user: req.user._id, read: false })
    ]);
    res.json({ items, unread });
};

// @route POST /api/me/notifications/read
export const markInboxRead = async (req, res) => {
    await Notification.updateMany({ user: req.user._id, read: false }, { $set: { read: true } });
    res.json({ ok: true });
};

// @route POST /api/me/push  { subscription }
export const addPushSubscription = async (req, res) => {
    const sub = req.body?.subscription;
    const endpoint = v.url(sub?.endpoint, 'Endpoint');
    if (!endpoint?.startsWith('https://')) throw httpError(400, 'Invalid subscription');
    const keys = {
        p256dh: v.str(sub?.keys?.p256dh, { min: 10, max: 200, field: 'key', required: true }),
        auth: v.str(sub?.keys?.auth, { min: 10, max: 100, field: 'key', required: true })
    };
    // One phone belongs to whoever is signed in on it now: drop it from anyone else first. Only the phone
    // itself knows its keys, so knowing the address alone can't take someone's notifications away.
    await User.updateMany({ _id: { $ne: req.user._id } }, { $pull: { pushSubscriptions: { endpoint, 'keys.auth': keys.auth, 'keys.p256dh': keys.p256dh } } });
    await User.updateOne({ _id: req.user._id }, { $pull: { pushSubscriptions: { endpoint } } });
    await User.updateOne({ _id: req.user._id }, { $push: { pushSubscriptions: { $each: [{ endpoint, keys }], $slice: -5 } } });
    res.json({ ok: true });
};

// @route DELETE /api/me/push  { endpoint }
export const removePushSubscription = async (req, res) => {
    const endpoint = v.str(req.body?.endpoint, { max: 1000, field: 'Endpoint', required: true });
    await User.updateOne({ _id: req.user._id }, { $pull: { pushSubscriptions: { endpoint } } });
    res.json({ ok: true });
};

// @route POST /api/me/feedback  { message }
export const sendFeedback = async (req, res) => {
    const message = v.str(req.body?.message, { min: MIN_TEXT, max: 1000, field: 'Your message', required: true });
    await Feedback.create({ userId: req.user._id, message });
    res.status(201).json({ ok: true });
};

// @route DELETE /api/me  { password }
// Deletes the account, profile, photo, preferences and every rating given or received.
// Past match results stay (they belong to everyone), shown as "Former player".
export const deleteMe = async (req, res) => {
    if (req.user.role === 'organizer') throw httpError(400, 'The organizer account cannot be deleted from the app');
    const user = await User.findById(req.user._id).select('+passwordHash');
    // Password accounts confirm with the password; Google-only accounts type their email.
    const confirmed = user.hasPassword
        ? await user.matchPassword(req.body?.password)
        : String(req.body?.password || '').trim().toLowerCase() === user.email;
    if (!confirmed) throw httpError(400, user.hasPassword ? 'Password is wrong' : 'Type your email exactly to confirm');

    const player = req.player;
    if (player) {
        if (player.avatarPublicId) cloudinary.uploader.destroy(player.avatarPublicId).catch(() => {});
        await Promise.all([
            PeerRating.deleteMany({ $or: [{ rater: player._id }, { ratee: player._id }] }),
            RatingHistory.deleteMany({ player: player._id }),
            Preference.deleteOne({ player: player._id }),
            Preference.updateMany({}, { $pull: { with: player._id, avoid: player._id } }),
            Match.updateMany({ status: 'upcoming' }, { $pull: { rsvps: { player: player._id }, teamA: player._id, teamB: player._id } })
        ]);
        await player.deleteOne();
    }
    await Feedback.deleteMany({ userId: user._id });
    await Notification.deleteMany({ user: user._id });
    await user.deleteOne();
    await recomputeStandings();

    res.clearCookie('refreshToken', { path: '/api/auth' });
    res.json({ ok: true });
};

// @route GET /api/players  — the squad, as public cards
export const listPlayers = async (req, res) => {
    // Members get names in alphabetical order (the app sorts the ratings it may see): a sorted list would give hidden ratings away.
    const players = await Player.find().collation({ locale: 'en' }).sort(isOrganizer(req) ? { overall: -1, name: 1 } : { name: 1 });
    const viewer = { isOrganizer: isOrganizer(req), player: req.player };
    res.json(players.map(p => publicPlayer(p, { viewer })));
};

/** A player's last 10 match ratings, oldest first. `matches` are newest first. */
const trendOf = (matches, playerId) => matches
    .map(m => ({ matchId: String(m._id), kickoff: m.kickoff, score: (m.playerRatings || []).find(x => String(x.player) === String(playerId))?.score }))
    .filter(x => x.score !== undefined)
    .slice(0, 10)
    .reverse();

// @route GET /api/players/:id  — one public card plus recent matches
export const getPlayer = async (req, res) => {
    v.requireId(req.params.id, 'player');
    const player = await Player.findById(req.params.id);
    if (!player) throw httpError(404, 'Player not found');

    const recent = await Match.find({ status: 'completed', $or: [{ teamA: player._id }, { teamB: player._id }] })
        .sort({ kickoff: -1 }).limit(300).select('place kickoff teamA teamB score stats mvp ratingsFinalized playerRatings').lean();

    const forViewer = { isOrganizer: isOrganizer(req), player: req.player };
    res.json({
        // Match ratings, oldest first, for the form chart (hidden works both ways).
        trend: seesNumbers(player, forViewer) ? trendOf(recent, player._id) : [],
        player: publicPlayer(player, { viewer: { isOrganizer: isOrganizer(req), player: req.player } }),
        recent: recent.map(m => {
            const onA = m.teamA.some(id => String(id) === String(player._id));
            const mine = m.stats.find(s => String(s.player) === String(player._id));
            const [us, them] = onA ? [m.score.a, m.score.b] : [m.score.b, m.score.a];
            return {
                matchId: String(m._id),
                place: m.place,
                kickoff: m.kickoff,
                result: us > them ? 'W' : us === them ? 'D' : 'L',
                score: `${us}-${them}`,
                goals: mine?.goals || 0,
                mvp: m.ratingsFinalized && String(m.mvp) === String(player._id)
            };
        })
    });
};

// @route GET /api/me/progress  — my private progress: medals, streaks, season and best partner
export const getProgress = async (req, res) => {
    const player = requirePlayer(req);
    const since = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1));
    const matches = await Match.find({ status: 'completed', kickoff: { $gte: since } }).select('teamA teamB score attendance mvp ratingsFinalized kickoff playerRatings').sort({ kickoff: -1 }).lean();
    const me = String(player._id);
    const mine = pairs(matches).filter(p => p.players.includes(me));
    const partner = mine.filter(p => p.together >= DUO_MIN_TOGETHER).sort((a, b) => b.wins / b.together - a.wins / a.together || b.together - a.together)[0]
        ?? mine.sort((a, b) => b.together - a.together)[0];
    const partnerId = partner?.players.find(x => x !== me);
    const partnerDoc = partnerId ? await Player.findById(partnerId) : null;
    const playedThisYear = matches.filter(m => [...m.teamA, ...m.teamB].some(x => String(x) === me)).length;
    res.json({
        medals: medalProgress(player),
        trend: trendOf(matches, player._id),
        streaks: player.streaks || {},
        season: { played: playedThisYear, ofTotal: matches.length, mvp: matches.filter(m => m.ratingsFinalized && String(m.mvp) === me).length },
        partner: partnerDoc ? { player: publicPlayer(partnerDoc, { viewer: { isOrganizer: isOrganizer(req), player } }), together: partner.together, wins: partner.wins, isDuo: partner.together >= DUO_MIN_TOGETHER } : null
    });
};
