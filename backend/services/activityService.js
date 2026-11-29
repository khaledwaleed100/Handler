/**
 * Telling the organizer who replied.
 *
 * Replies that players made themselves are listed on the Organizer page, and sent to the
 * organizer's phone in groups: the first reply at once, then at most one alert per match
 * every 15 minutes with everything new since the last one. Award and rating votes are
 * private and never appear here.
 */
import Match from '../models/Match.js';
import Player from '../models/Player.js';
import User from '../models/User.js';
import { rsvpLists } from './matchService.js';
import { notifyUsers } from './pushService.js';

export const ALERT_GAP_MS = 15 * 60 * 1000;
const RECENT_MS = 7 * 24 * 3600 * 1000;
const LABELS = [['in', 'In'], ['maybe', 'Maybe'], ['out', "Can't make it"]];

/** The organizer accounts and their player ids (their own replies aren't news to them). */
const organizerIds = async () => {
    const userIds = (await User.find({ role: 'organizer' }).select('_id').lean()).map(u => u._id);
    const players = await Player.find({ user: { $in: userIds } }).select('_id').lean();
    return { userIds, playerIds: new Set(players.map(p => String(p._id))) };
};

const ownReplies = (match, organizerPlayers) =>
    (match.rsvps || []).filter(r => !r.byOrganizer && !organizerPlayers.has(String(r.player)));

/** Latest replies on matches that are coming up or recent, newest first. */
export const recentReplies = async (limit = 30) => {
    const { playerIds } = await organizerIds();
    const matches = await Match.find({ kickoff: { $gte: new Date(Date.now() - RECENT_MS) } })
        .select('place kickoff rsvps').lean();
    return matches
        .flatMap(m => ownReplies(m, playerIds).map(r => ({
            matchId: String(m._id), place: m.place, kickoff: m.kickoff, playerId: String(r.player), status: r.status, at: r.at
        })))
        .sort((a, b) => b.at - a.at)
        .slice(0, limit);
};

/**
 * Sends the organizer the replies they haven't been told about, unless the last alert for this
 * match was under 15 minutes ago. Returns the message sent, or null when there was nothing to send.
 */
export const sendReplyAlert = async (matchId, now = new Date()) => {
    const match = await Match.findById(matchId);
    if (!match || match.status !== 'upcoming' || match.kickoff <= now) return null;
    const last = match.replyAlertAt;
    if (last && now - last < ALERT_GAP_MS) return null;

    const { userIds, playerIds } = await organizerIds();
    const fresh = ownReplies(match, playerIds).filter(r => !last || r.at > last);
    if (!fresh.length) return null;

    // Claim this round first, so two replies arriving together send one alert.
    const claimed = await Match.updateOne({ _id: match._id, replyAlertAt: last }, { $set: { replyAlertAt: now } }, { timestamps: false });
    if (!claimed.modifiedCount) return null;

    const players = await Player.find({ _id: { $in: fresh.map(r => r.player) } }).select('name').lean();
    const nameOf = new Map(players.map(p => [String(p._id), p.name.split(' ')[0]]));
    const body = LABELS
        .map(([status, label]) => {
            const names = fresh.filter(r => r.status === status).map(r => nameOf.get(String(r.player)) || '?');
            return names.length ? `${label}: ${names.join(', ')}` : null;
        })
        .filter(Boolean)
        .join(' · ');
    const message = {
        title: `⚽ ${rsvpLists(match).confirmed.length}/${match.capacity} in · ${match.place}`,
        body,
        url: `/matches/${match._id}`
    };
    await notifyUsers(userIds, message);
    return message;
};

/** For the timer: sends the grouped alerts that became due. */
export const sendDueReplyAlerts = async (now = new Date()) => {
    const matches = await Match.find({ status: 'upcoming', kickoff: { $gt: now }, 'rsvps.0': { $exists: true } }).select('_id').lean();
    let sent = 0;
    for (const m of matches) if (await sendReplyAlert(m._id, now)) sent++;
    return sent;
};
