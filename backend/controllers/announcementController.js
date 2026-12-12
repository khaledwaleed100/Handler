import User from '../models/User.js';
import Announcement from '../models/Announcement.js';
import Player from '../models/Player.js';
import { httpError } from '../utils/httpError.js';
import * as v from '../utils/validate.js';
import { notifyEveryone, notifyPlayers, keepInInbox } from '../services/pushService.js';

/** At most one phone notification or email every 10 minutes, and one reminder per announcement every 6 hours. */
const SEND_GAP = 10 * 60 * 1000;
const REMIND_GAP = 6 * 3600 * 1000;
const LIST_SIZE = 30;

const short = (s, n = 140) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const content = (a) => ({ _id: String(a._id), title: a.title, body: a.body, titleAr: a.titleAr || '', bodyAr: a.bodyAr || '', createdAt: a.createdAt });
const cleanPlayer = (p) => ({ _id: String(p._id), name: p.name, avatarUrl: p.avatarUrl || null });

/** Everyone the announcement is for: all players except the author. */
const audience = async (author) => {
    const players = await Player.find(author?._id ? { _id: { $ne: author._id } } : {}).select('name avatarUrl user').lean();
    return players;
};

const load = async (id) => {
    v.requireId(id, 'announcement');
    const a = await Announcement.findById(id);
    if (!a) throw httpError(404, 'Announcement not found');
    return a;
};

// ── Members ──────────────────────────────────────────────────────────────

// @route GET /api/announcements  — newest first, with whether I have seen each one (never who else has)
export const list = async (req, res) => {
    const me = String(req.player?._id);
    const items = await Announcement.find().sort({ createdAt: -1 }).limit(LIST_SIZE).lean();
    // Your own updates are never "new" to you.
    res.json(items.map(a => ({ ...content(a), seen: String(a.createdBy) === String(req.user._id) || (a.seenBy || []).some(s => String(s.player) === me) })));
};

// @route POST /api/announcements/:id/seen  — called once when it is on my screen; repeating it changes nothing
export const markSeen = async (req, res) => {
    v.requireId(req.params.id, 'announcement');
    if (!req.player) throw httpError(403, 'No player profile');
    // The author's own views don't count: the list is "who among the others has seen it".
    await Announcement.updateOne(
        { _id: req.params.id, createdBy: { $ne: req.user._id }, 'seenBy.player': { $ne: req.player._id } },
        { $push: { seenBy: { player: req.player._id, at: new Date() } } }
    );
    res.json({ ok: true });
};

// ── Organizer ────────────────────────────────────────────────────────────

/** `people`: everyone it is for. Only they are counted, so a removed player can't inflate the numbers. */
const organizerRow = (a, people) => {
    const ids = new Set(people.map(p => String(p._id)));
    return {
        ...content(a), pushed: a.pushed, emailed: a.emailed,
        seenCount: (a.seenBy || []).filter(s => ids.has(String(s.player))).length, total: ids.size,
        lastRemindedAt: a.lastRemindedAt || null
    };
};

// @route GET /api/organizer/announcements
export const organizerList = async (req, res) => {
    const [items, people] = await Promise.all([Announcement.find().sort({ createdAt: -1 }).limit(LIST_SIZE).lean(), audience(req.player)]);
    res.json(items.map(a => organizerRow(a, people)));
};

// @route POST /api/organizer/announcements  { title, body, titleAr?, bodyAr?, push, email }
export const create = async (req, res) => {
    const title = v.str(req.body?.title, { min: 2, max: 80, field: 'Title', required: true });
    const body = v.str(req.body?.body, { min: 2, max: 1500, field: 'Text', required: true });
    const titleAr = v.str(req.body?.titleAr, { max: 80, field: 'Arabic title' }) || '';
    const bodyAr = v.str(req.body?.bodyAr, { max: 1500, field: 'Arabic text' }) || '';
    const push = req.body?.push === undefined ? false : v.bool(req.body.push, 'Phone notification');
    const email = req.body?.email === undefined ? false : v.bool(req.body.email, 'Email');
    if (!!titleAr !== !!bodyAr) throw httpError(400, 'Write both the Arabic title and the Arabic text, or neither');

    if (push || email) {
        const last = await Announcement.findOne({ createdBy: req.user._id, $or: [{ pushed: true }, { emailed: true }] }).sort({ createdAt: -1 }).select('createdAt').lean();
        if (last && Date.now() - new Date(last.createdAt) < SEND_GAP) throw httpError(429, 'You sent a notification less than 10 minutes ago');
    }
    const a = await Announcement.create({ title, body, titleAr, bodyAr, createdBy: req.user._id, pushed: push, emailed: email });
    // In everyone's updates inbox either way (a phone notification adds it itself).
    if (!push) {
        const others = await User.find({ _id: { $ne: req.user._id } }).select('_id').lean();
        await keepInInbox(others.map(u => u._id), { title, body: short(body), url: '/news' });
    }
    // Sent in the background: nobody waits for every phone and email.
    if (push || email) {
        notifyEveryone({ title: short(title, 60), body: short(body), url: '/home' }, req.user._id, { email, push })
            .catch(err => console.error('Announcement notify failed:', err.message));
    }
    res.status(201).json({ announcement: organizerRow(a.toObject(), await audience(req.player)), pushed: push, emailed: email });
};

// @route DELETE /api/organizer/announcements/:id
export const remove = async (req, res) => {
    const a = await load(req.params.id);
    await a.deleteOne();
    res.json({ ok: true });
};

// @route GET /api/organizer/announcements/:id/seen  — who has seen it and who hasn't
export const seenBy = async (req, res) => {
    const a = await load(req.params.id);
    const people = await audience(req.player);
    const when = new Map((a.seenBy || []).map(s => [String(s.player), s.at]));
    const seen = people.filter(p => when.has(String(p._id))).map(p => ({ ...cleanPlayer(p), at: when.get(String(p._id)) }))
        .sort((x, y) => new Date(x.at) - new Date(y.at));
    const notYet = people.filter(p => !when.has(String(p._id))).map(cleanPlayer);
    res.json({ seen, notYet, total: people.length });
};

// @route POST /api/organizer/announcements/:id/remind  — one phone notification to only those who haven't seen it
export const remind = async (req, res) => {
    const a = await load(req.params.id);
    if (a.lastRemindedAt && Date.now() - +a.lastRemindedAt < REMIND_GAP) throw httpError(429, 'You reminded them less than 6 hours ago');
    const people = await audience(req.player);
    const when = new Set((a.seenBy || []).map(s => String(s.player)));
    const targets = people.filter(p => !when.has(String(p._id))).map(p => String(p._id));
    if (!targets.length) throw httpError(400, 'Everyone has seen it');
    a.lastRemindedAt = new Date();
    await a.save();
    notifyPlayers(targets, { title: short(a.title, 60), body: short(a.body), url: '/home' })
        .catch(err => console.error('Announcement reminder failed:', err.message));
    res.json({ recipients: targets.length, lastRemindedAt: a.lastRemindedAt });
};
