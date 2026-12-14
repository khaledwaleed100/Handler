/**
 * What each kind of viewer is allowed to see. Every API response that
 * contains player or match data goes through one of these functions, so the
 * privacy rules live in one place:
 *
 *   - Everyone:        public card (name, position, character, stats, form, positive badges) and ratings,
 *                        unless the viewer or the player turned ratings off (it works both ways).
 *   - The player:      + own punctuality, the private "on the up" cheer, progress on every medal
 *                        and always their own ratings.
 *   - The organizer:   + every rating and level, contact details, punctuality, concern flag
 *
 * Never sent to anyone: who rated whom, MVP votes, "play again" answers,
 * "play with / prefer not" choices.
 */
import { cleanFigure } from '../models/figure.js';
import Player from '../models/Player.js';
import User from '../models/User.js';
import { MIN_RATERS, eloToSkill, levelOf, tierOf } from './ratingService.js';
import { medalProgress, shownBadges } from './badgeService.js';
import { rsvpLists } from './matchService.js';
import { publicKey } from './pushService.js';

/** Notifications the organizer sends by hand (automatic reminders aren't shown as messages). */
const ORGANIZER_SENT = ['ask', 'soon', 'message', 'details'];

/** Changes of the "show ratings" setting allowed in a calendar month. */
export const RATING_CHANGES_PER_MONTH = 3;
export const thisMonth = (now = new Date()) => new Date(now).toLocaleDateString('en-CA', { timeZone: process.env.TZ_DISPLAY || 'Africa/Cairo' }).slice(0, 7);
export const ratingVisibility = (user, player) => {
    const used = user?.ratingToggles?.month === thisMonth() ? user.ratingToggles.count || 0 : 0;
    return { show: !player?.ratingsHidden, used, left: Math.max(0, RATING_CHANGES_PER_MONTH - used), locked: used >= RATING_CHANGES_PER_MONTH };
};

const plain = (doc) => (doc?.toObject ? doc.toObject() : doc);

export const badgesFor = (p) => {
    const b = [];
    const s = p.stats || {};
    const r = p.reliability || {};
    const counted = (r.onTime || 0) + (r.late || 0) + (r.noShow || 0);
    if (counted >= 5 && (r.onTime || 0) / counted >= 0.9 && (r.lateDrop || 0) <= 1) b.push('reliable');
    // Player of the Match and matches played are earned badges now (see badgeService).
    if ((s.matches || 0) >= 5 && (s.goals || 0) / s.matches >= 1) b.push('scorer');
    // Streaks: 3 or more in a row (the number is shown with the badge).
    if ((p.streaks?.attendance || 0) >= 3) b.push('streak');
    if ((p.streaks?.unbeaten || 0) >= 3) b.push('unbeaten');
    return b;
};

const statsOf = ({ matches = 0, wins = 0, draws = 0, losses = 0, goals = 0, mvp = 0 } = {}) => ({ matches, wins, draws, losses, goals, mvp });

/**
 * May this viewer see this player's ratings? The organizer always may, and everyone may see their own.
 * Otherwise it works both ways: someone who turned ratings off sees nobody's, and nobody sees theirs.
 */
export const seesNumbers = (player, viewer) => {
    if (!viewer) return false;
    if (viewer.isOrganizer || (viewer.player && String(viewer.player._id) === String(player._id))) return true;
    return !viewer.player?.ratingsHidden && !player.ratingsHidden;
};

/** What everyone may see. Ratings (numbers) are added for a `viewer` who may see them (see seesNumbers). */
export const publicPlayer = (doc, { viewer = null } = {}) => {
    const p = plain(doc);
    if (!p) return null;
    return {
        _id: String(p._id),
        name: p.name,
        position: p.position,
        avatarUrl: p.avatarUrl,
        // The 3D avatar, only when the player chose to show it (otherwise the card keeps the photo).
        figure: p.figure && p.showFigure !== false ? cleanFigure(p.figure) : null,
        // They chose to keep their photo on cards: screens must not draw a made-up avatar for them.
        photoOnly: p.showFigure === false,
        stats: statsOf(p.stats),
        form: p.form || [],
        badges: badgesFor(p),
        // The crest: earned medals, { key, tier (1 bronze to 6 legend), n, next }.
        earned: shownBadges(p),
        streaks: { attendance: p.streaks?.attendance || 0, unbeaten: p.streaks?.unbeaten || 0 },
        ...(seesNumbers(p, viewer) ? { overall: p.overall, provisional: p.provisional, attrs: p.attrs } : {}),
        ...(viewer?.isOrganizer ? { level: levelOf(p.overall), tier: tierOf(p.overall) } : {})
    };
};

/** What a player sees about themselves. */
export const selfPlayer = (doc, { organizer = false } = {}) => {
    const p = plain(doc);
    const showPeer = (p.peer?.raterCount || 0) >= MIN_RATERS;
    return {
        ...publicPlayer(p, { viewer: { isOrganizer: organizer, player: p } }),
        rising: !!p.rising,
        // Your own avatar, even while it's switched off, so you can edit it and switch it back on.
        myFigure: cleanFigure(p.figure),
        showFigure: p.showFigure !== false,
        medals: medalProgress(p),
        reliability: p.reliability,
        ...(organizer ? {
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
    const { medals, ...self } = selfPlayer(p, { organizer: true });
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
const loadPlayerCards = async (matches, viewer) => {
    const ids = new Set();
    for (const m of matches) {
        for (const r of m.rsvps || []) ids.add(String(r.player));
        for (const id of [...(m.teamA || []), ...(m.teamB || [])]) ids.add(String(id));
        for (const s of m.stats || []) ids.add(String(s.player));
        if (m.mvp) ids.add(String(m.mvp));
    }
    const players = (await Player.find({ _id: { $in: [...ids] } })).map(plain);
    return {
        cards: Object.fromEntries(players.map(p => [String(p._id), publicPlayer(p, { viewer })])),
        byId: new Map(players.map(p => [String(p._id), p]))
    };
};

/** The top three, winner first. Older matches without a saved top three show the winner alone. */
const podium = (m) => (m.mvpTop?.length ? m.mvpTop.map(String) : [String(m.mvp)]);

const countKudos = (list = []) => {
    const counts = new Map();
    for (const k of list) {
        const key = `${k.to}|${k.sticker}`;
        counts.set(key, (counts.get(key) || 0) + 1);
    }
    return [...counts].map(([key, n]) => { const [player, sticker] = key.split('|'); return { player, sticker, n }; });
};

const matchSummary = (m, viewer, byId = null) => {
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
        // The three best rated (winner first), once the rating round is over.
        mvpTop: m.ratingsFinalized && m.mvp ? podium(m).map(player => ({ player })) : [],
        // Match ratings the viewer may see (hidden works both ways, as for the overall).
        playerRatings: m.ratingsFinalized ? (m.playerRatings || [])
            .filter(x => byId?.has(String(x.player)) && seesNumbers(byId.get(String(x.player)), viewer))
            .map(x => ({ player: String(x.player), score: x.score })) : [],
        ratings: m.status === 'completed' ? {
            closesAt: m.ratingsClosesAt,
            finalized: m.ratingsFinalized,
            myTaskPending: !!task && !task.done && !m.ratingsFinalized,
            done: (m.ratingAssignments || []).filter(a => a.done).length,
            total: (m.ratingAssignments || []).length
        } : null,
        myAttendance: (m.attendance || []).find(a => String(a.player) === me) || null,
        // Stickers received, counted; who gave them is never sent.
        kudos: countKudos(m.kudos),
        myKudos: (m.kudos || []).filter(k => String(k.from) === me).map(k => ({ to: String(k.to), sticker: k.sticker })),
        // Payment: everyone sees only their own tick.
        myPaid: (m.paid || []).some(x => String(x) === me),
        paid: viewer.isOrganizer ? (m.paid || []).map(String) : undefined,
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
    const { cards, byId } = await loadPlayerCards([m], viewer);
    return { ...matchSummary(m, viewer, byId), players: cards };
};

export const matchListView = async (matches, viewer) => {
    const list = matches.map(plain);
    const { cards, byId } = await loadPlayerCards(list, viewer);
    return { matches: list.map(m => matchSummary(m, viewer, byId)), players: cards };
};

export const meView = async (user, player) => ({
    ratingVisibility: ratingVisibility(user, player),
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
    player: player ? selfPlayer(player, { organizer: user.role === 'organizer' }) : null,
    // Private nicknames this person gave to others.
    aliases: Object.fromEntries(user.aliases || []),
    pushKey: publicKey()
});

export const usersById = async (ids) => {
    const users = await User.find({ _id: { $in: ids } });
    return new Map(users.map(u => [String(u._id), u]));
};
