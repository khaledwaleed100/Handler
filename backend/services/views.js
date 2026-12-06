/**
 * What each kind of viewer is allowed to see. Every API response that
 * contains player or match data goes through one of these functions, so the
 * privacy rules live in one place:
 *
 *   - Everyone:        public card (name, position, character, stats, form, positive badges). No ratings.
 *   - The player:      + own punctuality, the private "on the up" cheer and their own level
 *                        (best this year, so it never drops). No numbers.
 *   - The organizer:   + every rating and level, contact details, punctuality, concern flag
 *
 * Never sent to anyone: who rated whom, MVP votes, "play again" answers,
 * "play with / prefer not" choices.
 */
import Player from '../models/Player.js';
import User from '../models/User.js';
import { MIN_RATERS, eloToSkill, levelOf, styleOf } from './ratingService.js';
import { rsvpLists } from './matchService.js';
import { publicKey } from './pushService.js';

/** Notifications the organizer sends by hand (automatic reminders aren't shown as messages). */
const ORGANIZER_SENT = ['ask', 'soon', 'message', 'details'];

const plain = (doc) => (doc?.toObject ? doc.toObject() : doc);

export const badgesFor = (p) => {
    const b = [];
    const s = p.stats || {};
    const r = p.reliability || {};
    const counted = (r.onTime || 0) + (r.late || 0) + (r.noShow || 0);
    if (counted >= 5 && (r.onTime || 0) / counted >= 0.9 && (r.lateDrop || 0) <= 1) b.push('reliable');
    if ((s.mvp || 0) >= 1) b.push('mvp');
    if ((s.matches || 0) >= 5 && (s.goals || 0) / s.matches >= 1) b.push('scorer');
    if ((s.matches || 0) >= 25) b.push('veteran');
    // Streaks: 3 or more in a row (the number is shown with the badge).
    if ((p.streaks?.attendance || 0) >= 3) b.push('streak');
    if ((p.streaks?.unbeaten || 0) >= 3) b.push('unbeaten');
    return b;
};

const statsOf = ({ matches = 0, wins = 0, draws = 0, losses = 0, goals = 0, mvp = 0 } = {}) => ({ matches, wins, draws, losses, goals, mvp });

/** What everyone may see. Ratings (numbers) are added only when `numbers` is true: the organizer. */
export const publicPlayer = (doc, { numbers = false } = {}) => {
    const p = plain(doc);
    if (!p) return null;
    return {
        _id: String(p._id),
        name: p.name,
        position: p.position,
        avatarUrl: p.avatarUrl,
        style: styleOf(p.attrs, p.position, p.peer),
        stats: statsOf(p.stats),
        form: p.form || [],
        badges: badgesFor(p),
        streaks: { attendance: p.streaks?.attendance || 0, unbeaten: p.streaks?.unbeaten || 0 },
        ...(numbers ? { overall: p.overall, level: levelOf(p.overall), lockedLevel: p.lockedLevel ?? null, provisional: p.provisional, attrs: p.attrs } : {})
    };
};

/** The level a player sees for themselves: their best this year, or today's if that's higher. */
export const ownLevel = (p) => {
    const now = levelOf(p.overall ?? 60);
    return p.bestLevel?.year === new Date().getUTCFullYear() ? Math.max(p.bestLevel.level || 0, now) : now;
};

/** What a player sees about themselves. */
export const selfPlayer = (doc, { numbers = false } = {}) => {
    const p = plain(doc);
    const showPeer = (p.peer?.raterCount || 0) >= MIN_RATERS;
    return {
        ...publicPlayer(p, { numbers }),
        rising: !!p.rising,
        myLevel: ownLevel(p),
        reliability: p.reliability,
        ...(numbers ? {
            selfRating: p.selfRating,
            peer: showPeer ? { attrs: p.peer.attrs, raterCount: p.peer.raterCount } : null,
            resultsSkill: Math.round(eloToSkill(p.elo ?? 1000))
        } : {})
    };
};

export const organizerPlayer = (doc, user) => {
    const p = plain(doc);
    const u = plain(user) || {};
    // The organizer works with today's level (`level`), not the player's never-dropping one.
    const { myLevel, ...self } = selfPlayer(p, { numbers: true });
    return {
        ...self,
        role: u.role,
        contact: {
            email: u.email,
            // The phone number is only shown if the player agreed to share it.
            phone: u.contactConsentAt ? u.phone : null
        },
        concernFlag: !!p.concernFlag
    };
};

/** Loads all players referenced by the matches, as public cards keyed by id. */
const loadPlayerCards = async (matches, numbers) => {
    const ids = new Set();
    for (const m of matches) {
        for (const r of m.rsvps || []) ids.add(String(r.player));
        for (const id of [...(m.teamA || []), ...(m.teamB || [])]) ids.add(String(id));
        for (const s of m.stats || []) ids.add(String(s.player));
        if (m.mvp) ids.add(String(m.mvp));
    }
    const players = await Player.find({ _id: { $in: [...ids] } });
    return Object.fromEntries(players.map(p => [String(p._id), publicPlayer(p, { numbers })]));
};

const matchSummary = (m, viewer) => {
    const me = viewer.player ? String(viewer.player._id) : null;
    const lists = rsvpLists(m);
    const showTeams = m.teamsPublished || viewer.isOrganizer;
    const myRsvp = m.rsvps.find(r => String(r.player) === me);
    const task = m.ratingAssignments?.find(a => String(a.rater) === me);

    return {
        _id: String(m._id),
        place: m.place,
        mapUrl: m.mapUrl,
        kickoff: m.kickoff,
        capacity: m.capacity,
        repeatWeekly: !!m.repeatWeekly,
        status: m.status,
        // Replies closed and the match is history (result may still be missing).
        kickedOff: new Date(m.kickoff).getTime() <= Date.now(),
        // `maybe` stays as an empty list for installed copies of the app that still expect it.
        rsvp: { ...lists, maybe: [] },
        myRsvp: myRsvp && myRsvp.status !== 'maybe' ? myRsvp.status : null,
        myPlace: lists.confirmed.includes(me) ? 'confirmed' : lists.waitlist.includes(me) ? 'waitlist' : null,
        teamsPublished: m.teamsPublished,
        teamA: showTeams ? m.teamA.map(String) : [],
        teamB: showTeams ? m.teamB.map(String) : [],
        score: m.status === 'completed' ? m.score : null,
        stats: m.status === 'completed' ? m.stats.map(s => ({ player: String(s.player), goals: s.goals })) : [],
        mvp: m.ratingsFinalized && m.mvp ? String(m.mvp) : null,
        ratings: m.status === 'completed' ? {
            closesAt: m.ratingsClosesAt,
            finalized: m.ratingsFinalized,
            myTaskPending: !!task && !task.done && !m.ratingsFinalized,
            done: (m.ratingAssignments || []).filter(a => a.done).length,
            total: (m.ratingAssignments || []).length
        } : null,
        myAttendance: (m.attendance || []).find(a => String(a.player) === me) || null,
        // Organizer-only details.
        attendance: viewer.isOrganizer ? m.attendance : undefined,
        seen: viewer.isOrganizer ? (m.seenBy || []).map(x => String(x.player)) : undefined,
        notifications: viewer.isOrganizer ? (m.notifications || []).slice(-5) : undefined,
        // What the organizer sent about this match (newest first), visible to everyone.
        messages: (m.notifications || [])
            .filter(n => ORGANIZER_SENT.includes(n.kind) && (n.note || n.kind === 'details'))
            .map(n => ({ kind: n.kind, at: n.at, text: n.note || '', ...(viewer.isOrganizer ? { recipients: n.recipients } : {}) }))
            .reverse()
    };
};

export const matchView = async (match, viewer) => {
    const m = plain(match);
    return { ...matchSummary(m, viewer), players: await loadPlayerCards([m], viewer.isOrganizer) };
};

export const matchListView = async (matches, viewer) => {
    const list = matches.map(plain);
    return { matches: list.map(m => matchSummary(m, viewer)), players: await loadPlayerCards(list, viewer.isOrganizer) };
};

export const meView = async (user, player) => ({
    user: {
        _id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
        phone: user.phone,
        contactConsent: !!user.contactConsentAt,
        hasPassword: !!user.hasPassword,
        preferences: user.preferences
    },
    player: player ? selfPlayer(player, { numbers: user.role === 'organizer' }) : null,
    // Private nicknames this person gave to others.
    aliases: Object.fromEntries(user.aliases || []),
    pushKey: publicKey()
});

export const usersById = async (ids) => {
    const users = await User.find({ _id: { $in: ids } });
    return new Map(users.map(u => [String(u._id), u]));
};
