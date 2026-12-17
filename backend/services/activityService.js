/**
 * Telling the organizer who replied.
 *
 * Replies that players made themselves are listed on the Organizer page, and sent to the
 * organizer's phone in groups: the first reply at once, then at most one alert per match
 * every 15 minutes with everything new since the last one. A changed answer is never grouped:
 * the organizer hears at once, with who moved up from the waitlist. Award and rating votes
 * are private and never appear here.
 */
import Match from '../models/Match.js';
import Player from '../models/Player.js';
import User from '../models/User.js';
import { rsvpLists } from './matchService.js';
import { notifyUsers } from './pushService.js';
import { localize } from './messages.js';

export const ALERT_GAP_MS = 15 * 60 * 1000;
/** The Replies list keeps the last day; older replies drop off by themselves. */
const RECENT_MS = 24 * 3600 * 1000;

/** The organizer accounts and their player ids (their own replies aren't news to them). */
const organizerIds = async () => {
    const userIds = (await User.find({ role: 'organizer' }).select('_id').lean()).map(u => u._id);
    const players = await Player.find({ user: { $in: userIds } }).select('_id').lean();
    return { userIds, playerIds: new Set(players.map(p => String(p._id))) };
};

const ownReplies = (match, organizerPlayers) =>
    (match.rsvps || []).filter(r => r.status !== 'maybe' && !r.byOrganizer && !organizerPlayers.has(String(r.player)));

const firstNames = async (ids) => {
    const players = await Player.find({ _id: { $in: ids } }).select('name').lean();
    const names = new Map(players.map(p => [String(p._id), p.name.split(' ')[0]]));
    return (id) => names.get(String(id)) || '?';
};

/** Latest replies on matches that are coming up or recent, newest first. */
export const recentReplies = async (limit = 200) => {
    const { playerIds } = await organizerIds();
    const since = new Date(Date.now() - RECENT_MS);
    const matches = await Match.find({ 'rsvps.at': { $gte: since } })
        .select('place kickoff capacity rsvps').lean();
    return matches
        .flatMap(m => {
            const waiting = new Set(rsvpLists(m).waitlist);
            return ownReplies(m, playerIds).filter(r => r.at >= since).map(r => ({
                matchId: String(m._id), place: m.place, kickoff: m.kickoff, playerId: String(r.player),
                status: waiting.has(String(r.player)) ? 'waitlist' : r.status,
                from: r.from === 'confirmed' ? 'in' : r.from || null, // set when it's a changed answer
                at: r.at
            }));
        })
        .sort((a, b) => b.at - a.at)
        .slice(0, limit);
};

/**
 * Sends the organizer the replies they haven't been told about, unless the last alert for this
 * match was under 15 minutes ago. Returns the message sent (in English), or null when there was nothing to send.
 */
export const sendReplyAlert = async (matchId, now = new Date()) => {
    const match = await Match.findById(matchId);
    if (!match || match.status !== 'upcoming' || match.kickoff <= now) return null;
    const last = match.replyAlertAt;
    if (last && now - last < ALERT_GAP_MS) return null;

    const { userIds, playerIds } = await organizerIds();
    const fresh = ownReplies(match, playerIds).filter(r => !r.told && (!last || r.at > last));
    if (!fresh.length) return null;

    // Claim this round first, so two replies arriving together send one alert.
    const claimed = await Match.updateOne({ _id: match._id, replyAlertAt: last }, { $set: { replyAlertAt: now } }, { timestamps: false });
    if (!claimed.modifiedCount) return null;

    const nameOf = await firstNames(fresh.map(r => r.player));
    const lists = rsvpLists(match);
    const groups = ['confirmed', 'waitlist', 'out']
        .map(list => ({ list, names: fresh.filter(r => lists[list].includes(String(r.player))).map(r => nameOf(r.player)) }))
        .filter(g => g.names.length);
    const message = { key: 'replyAlert', vars: { confirmed: lists.confirmed.length, capacity: match.capacity, place: match.place, groups }, url: `/matches/${match._id}` };
    await notifyUsers(userIds, message);
    return localize(message, 'en');
};

/** Matches whose change was emailed lately: someone tapping back and forth sends one email, not ten. */
const emailedAt = new Map();

/**
 * Tells the organizer at once that someone changed their answer and/or that players moved up from
 * the waitlist. Returns the message sent (in English), or null when there was nothing to say.
 */
export const sendChangeAlert = async (match, { playerId = null, from = null, to = null, promoted = [] }) => {
    const { userIds, playerIds } = await organizerIds();
    const changed = playerId && from && from !== to && !playerIds.has(String(playerId));
    if (!changed && !promoted.length) return null;
    const nameOf = await firstNames([playerId, ...promoted].filter(Boolean));
    const message = {
        key: 'changeAlert',
        vars: {
            confirmed: rsvpLists(match).confirmed.length, capacity: match.capacity, place: match.place,
            change: changed ? { who: nameOf(playerId), from, to } : null,
            promoted: promoted.map(nameOf),
            checkTeams: !!(match.teamsPublished && (from === 'confirmed' || promoted.length))
        },
        url: `/matches/${match._id}`
    };
    const key = String(match._id);
    const email = promoted.length > 0 || !(Date.now() - (emailedAt.get(key) || 0) < ALERT_GAP_MS);
    if (email) emailedAt.set(key, Date.now());
    await notifyUsers(userIds, message, { email });
    return localize(message, 'en');
};

/** For the timer: sends the grouped alerts that became due. */
export const sendDueReplyAlerts = async (now = new Date()) => {
    const matches = await Match.find({ status: 'upcoming', kickoff: { $gt: now }, 'rsvps.0': { $exists: true } }).select('_id').lean();
    let sent = 0;
    for (const m of matches) if (await sendReplyAlert(m._id, now)) sent++;
    return sent;
};
