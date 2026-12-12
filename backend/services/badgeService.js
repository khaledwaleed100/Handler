/**
 * Medals: things a player has done, earned for good and shown on their crest (all are positive;
 * nothing here can make anyone look bad). Each medal has six tiers:
 * Bronze, Silver, Gold, Platinum, Diamond, Legend.
 *
 * Everything is counted again from the saved matches each time standings change, so a corrected
 * result corrects the medals too. Only a tier that is new since the last count is announced, and
 * a tier once shown is never taken away.
 */
import Match from '../models/Match.js';
import Player from '../models/Player.js';
import { notifyPlayers } from './pushService.js';

/** How many it takes for each of the six tiers. */
export const BADGES = {
    goals: { steps: [10, 20, 30, 50, 75, 100], name: 'Goals' },
    braces: { steps: [2, 5, 10, 15, 25, 40], name: 'Braces' },
    hatTrick: { steps: [1, 3, 5, 8, 12, 20], name: 'Hat-trick' },
    topScorer: { steps: [1, 2, 3, 5, 8, 12], name: 'Top scorer of the month' },
    wins: { steps: [5, 15, 30, 50, 75, 100], name: 'Wins' },
    winRun: { steps: [3, 5, 7, 10, 12, 15], name: 'Winning run' },
    unbeaten: { steps: [3, 6, 10, 15, 20, 30], name: 'Unbeaten run' },
    cleanSheet: { steps: [3, 7, 12, 20, 30, 40], name: 'Clean sheet' },
    keeperMatches: { steps: [3, 8, 15, 25, 40, 60], name: 'Matches in goal' },
    matches: { steps: [10, 25, 50, 100, 150, 200], name: 'Matches played' },
    streak: { steps: [5, 10, 15, 25, 35, 50], name: 'Never misses' },
    fullMonth: { steps: [1, 3, 6, 9, 12, 18], name: 'Every match of the month' },
    onTime: { steps: [5, 15, 30, 50, 75, 100], name: 'On time' },
    duo: { steps: [10, 20, 35, 50, 70, 100], name: 'Dynamic duo' },
    kudos: { steps: [5, 15, 30, 50, 75, 100], name: 'Kudos' },
    // The same sticker again and again: what team-mates keep noticing about someone.
    kudosSpirit: { steps: [3, 8, 15, 25, 40, 60], name: 'Great spirit' },
    kudosPass: { steps: [3, 8, 15, 25, 40, 60], name: 'Best pass' },
    kudosWorker: { steps: [3, 8, 15, 25, 40, 60], name: 'Hardest worker' },
    kudosJoker: { steps: [3, 8, 15, 25, 40, 60], name: 'Made us laugh' },
    quick: { steps: [3, 8, 15, 25, 40, 60], name: 'First to say yes' },
    paid: { steps: [5, 15, 30, 50, 75, 100], name: 'Paid on time' },
    potm: { steps: [1, 3, 7, 12, 20, 30], name: 'Player of the Match' },
    rated7: { steps: [3, 8, 15, 25, 40, 60], name: 'Rated 7.0 or more' }
};
/** Which badge each sticker counts towards. */
const STICKER_BADGE = { spirit: 'kudosSpirit', pass: 'kudosPass', worker: 'kudosWorker', joker: 'kudosJoker' };
/** The areas the badges belong to. */
export const SECTIONS = {
    attacking: ['goals', 'braces', 'hatTrick', 'topScorer'],
    winning: ['wins', 'winRun', 'unbeaten'],
    defending: ['cleanSheet', 'keeperMatches'],
    commitment: ['matches', 'streak', 'fullMonth', 'onTime'],
    spirit: ['duo', 'kudos', 'kudosSpirit', 'kudosPass', 'kudosWorker', 'kudosJoker', 'quick', 'paid'],
    form: ['potm', 'rated7']
};
export const TIER_NAMES = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Legend'];
/** Raise this when the thresholds change: medals are then counted afresh, without notifications. */
export const MEDALS_VERSION = 2;
/** A month counts for "every match of the month" only with at least this many matches. */
const FULL_MONTH_MIN = 3;
/** A match rating of 7.0, on the internal scale. */
const GOOD_RATING = 70;

const zone = () => process.env.TZ_DISPLAY || 'Africa/Cairo';
const monthOf = (date) => {
    const local = new Date(new Date(date).toLocaleString('en-US', { timeZone: zone() }));
    return `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}`;
};

export const tierFor = (key, n) => BADGES[key].steps.filter(step => n >= step).length;

/** What every player has done: { playerId: { medalKey: count } }. Pure, for tests. */
export const countAchievements = (players, matches, now = new Date()) => {
    const counts = new Map(players.map(p => [String(p._id), {}]));
    const add = (id, key, by = 1) => {
        const c = counts.get(String(id));
        if (c && by) c[key] = (c[key] || 0) + by;
    };
    const keepMax = (id, key, n) => {
        const c = counts.get(String(id));
        if (c && n) c[key] = Math.max(c[key] || 0, n);
    };
    const position = new Map(players.map(p => [String(p._id), p.position]));

    const pairs = new Map();
    const months = new Map();
    const runs = new Map(); // player → wins in a row right now
    const thisMonth = monthOf(now);
    for (const m of [...matches].sort((a, b) => new Date(a.kickoff) - new Date(b.kickoff))) {
        const teamA = (m.teamA || []).map(String);
        const teamB = (m.teamB || []).map(String);
        const scoreA = m.score?.a ?? 0;
        const scoreB = m.score?.b ?? 0;
        for (const s of m.stats || []) {
            add(s.player, 'goals', s.goals || 0);
            if ((s.goals || 0) >= 2) add(s.player, 'braces');
            if ((s.goals || 0) >= 3) add(s.player, 'hatTrick');
        }
        for (const [team, mine, against] of [[teamA, scoreA, scoreB], [teamB, scoreB, scoreA]]) {
            for (const id of team) {
                runs.set(id, mine > against ? (runs.get(id) || 0) + 1 : 0);
                keepMax(id, 'winRun', runs.get(id));
                if (position.get(id) === 'GK') {
                    add(id, 'keeperMatches');
                    if (against === 0) add(id, 'cleanSheet');
                }
            }
            for (let i = 0; i < team.length; i++) for (let j = i + 1; j < team.length; j++) {
                const k = [team[i], team[j]].sort().join(':');
                pairs.set(k, (pairs.get(k) || 0) + 1);
            }
        }
        // Checked in on time by the organizer (or a late mark he took back). Unmarked players don't count.
        for (const a of m.attendance || []) if (a.state === 'on_time' || a.dispute?.state === 'accepted') add(a.player, 'onTime');
        for (const k of m.kudos || []) {
            add(k.to, 'kudos');
            if (STICKER_BADGE[k.sticker]) add(k.to, STICKER_BADGE[k.sticker]);
        }
        for (const id of m.paid || []) add(id, 'paid');
        if (m.ratingsFinalized) {
            if (m.mvp) add(m.mvp, 'potm');
            for (const r of m.playerRatings || []) if (r.score >= GOOD_RATING) add(r.player, 'rated7');
        }
        // The first "I'm in" (not entered by the organizer).
        const first = (m.rsvps || []).filter(r => r.status === 'in' && !r.byOrganizer).sort((a, b) => new Date(a.at) - new Date(b.at))[0];
        if (first) add(first.player, 'quick');

        const month = monthOf(m.kickoff);
        if (!months.has(month)) months.set(month, { matches: 0, played: new Map(), goals: new Map() });
        const mo = months.get(month);
        mo.matches++;
        for (const id of [...teamA, ...teamB]) mo.played.set(id, (mo.played.get(id) || 0) + 1);
        for (const s of m.stats || []) mo.goals.set(String(s.player), (mo.goals.get(String(s.player)) || 0) + (s.goals || 0));
    }
    for (const [k, n] of pairs) for (const id of k.split(':')) keepMax(id, 'duo', n);
    // Months count once they're over.
    for (const [month, mo] of months) {
        if (month >= thisMonth) continue;
        const top = Math.max(0, ...mo.goals.values());
        if (top > 0) for (const [id, g] of mo.goals) if (g === top) add(id, 'topScorer');
        if (mo.matches >= FULL_MONTH_MIN) for (const [id, n] of mo.played) if (n === mo.matches) add(id, 'fullMonth');
    }
    for (const p of players) {
        keepMax(p._id, 'matches', p.stats?.matches || 0);
        keepMax(p._id, 'wins', p.stats?.wins || 0);
        keepMax(p._id, 'streak', p.streaks?.bestAttendance || 0);
        keepMax(p._id, 'unbeaten', p.streaks?.bestUnbeaten || 0);
    }
    return counts;
};

/** Counts everyone's medals again, saves them, and tells players about new tiers (never on the first count). */
export const refreshBadges = async (now = new Date()) => {
    const [players, matches] = await Promise.all([
        Player.find().select('position stats streaks earned medalsVersion').lean(),
        Match.find({ status: 'completed' }).select('kickoff teamA teamB score stats mvp ratingsFinalized playerRatings rsvps attendance kudos paid').lean()
    ]);
    const counts = countAchievements(players, matches, now);
    const ops = [];
    const news = [];
    for (const p of players) {
        const current = p.medalsVersion === MEDALS_VERSION;
        const had = new Map((current ? p.earned || [] : []).map(e => [e.key, e]));
        const earned = [];
        const fresh = [];
        for (const key of Object.keys(BADGES)) {
            const n = counts.get(String(p._id))?.[key] || 0;
            const old = had.get(key);
            if (!n && !old) continue;
            // Never taken away: keep the best tier reached.
            const tier = Math.max(tierFor(key, n), old?.tier || 0);
            const isNew = tier > (old?.tier || 0);
            earned.push({ key, tier, n: Math.max(n, old?.n || 0), at: isNew ? now : old?.at ?? now });
            if (isNew) fresh.push(key);
        }
        const same = current && earned.length === had.size && earned.every(e => {
            const o = had.get(e.key);
            return o && o.tier === e.tier && o.n === e.n;
        });
        if (same) continue;
        ops.push({ updateOne: { filter: { _id: p._id }, update: { $set: { earned, medalsVersion: MEDALS_VERSION } } } });
        if (current && fresh.length) news.push({ id: String(p._id), fresh });
    }
    if (ops.length) await Player.bulkWrite(ops);
    for (const { id, fresh } of news) {
        const title = fresh.length === 1 ? `New badge: ${BADGES[fresh[0]].name} 🏅` : `${fresh.length} new badges 🏅`;
        notifyPlayers([id], { title, body: 'Tap to see it on your profile.', url: '/me?tab=medals' }).catch(() => {});
    }
    return news.length;
};

const medal = (key, e) => {
    const tier = e?.tier || 0;
    return { key, tier, n: e?.n || 0, next: BADGES[key].steps[tier] ?? null };
};

/** What a profile shows: earned medals, best tier first, then the order above. */
export const shownBadges = (p) => {
    const order = Object.keys(BADGES);
    return (p.earned || [])
        .filter(e => BADGES[e.key] && e.tier)
        .map(e => medal(e.key, e))
        .sort((a, b) => b.tier - a.tier || order.indexOf(a.key) - order.indexOf(b.key));
};

/** Every medal with how far along it is, for the player's own crest page. */
export const medalProgress = (p) => {
    const mine = new Map((p.earned || []).map(e => [e.key, e]));
    return Object.keys(BADGES).map(key => medal(key, mine.get(key)));
};
