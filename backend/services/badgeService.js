/**
 * Badges: things a player has done, earned for good and shown to everyone (all are positive;
 * nothing here can make anyone look bad). Each badge has up to three steps: bronze, silver, gold.
 *
 * Everything is counted again from the saved matches and awards each time standings change,
 * so a corrected result corrects the badges too. Only a step that is new since the last count
 * is announced, and a badge once shown is never taken away.
 */
import Match from '../models/Match.js';
import Player from '../models/Player.js';
import Poll from '../models/Poll.js';
import { notifyPlayers } from './pushService.js';

/** How many it takes for bronze, silver and gold. */
export const BADGES = {
    goals: { steps: [1, 10, 50], name: 'Goals' },
    hatTrick: { steps: [1, 3, 5], name: 'Hat-trick' },
    topScorer: { steps: [1, 3, 6], name: 'Top scorer of the month' },
    potm: { steps: [1, 5, 10], name: 'Player of the Match' },
    totw: { steps: [1, 5, 10], name: 'Team of the Week' },
    potw: { steps: [1, 3, 5], name: 'Player of the Week' },
    potmo: { steps: [1, 2, 3], name: 'Player of the Month' },
    matches: { steps: [25, 50, 100], name: 'Matches played' },
    streak: { steps: [5, 10, 20], name: 'Never misses' },
    unbeaten: { steps: [5, 10, 15], name: 'Unbeaten run' },
    fullMonth: { steps: [1, 3, 6], name: 'Every match of the month' },
    cleanSheet: { steps: [1, 5, 10], name: 'Clean sheet' },
    duo: { steps: [10, 25, 50], name: 'Dynamic duo' },
    quick: { steps: [5, 15, 30], name: 'First to say yes' }
};
/** A month counts for "every match of the month" only with at least this many matches. */
const FULL_MONTH_MIN = 3;

const zone = () => process.env.TZ_DISPLAY || 'Africa/Cairo';
const monthOf = (date) => {
    const local = new Date(new Date(date).toLocaleString('en-US', { timeZone: zone() }));
    return `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}`;
};

const tierFor = (key, n) => BADGES[key].steps.filter(step => n >= step).length;

/** What every player has done: { playerId: { badgeKey: count } }. Pure, for tests. */
export const countAchievements = (players, matches, polls, now = new Date()) => {
    const counts = new Map(players.map(p => [String(p._id), {}]));
    const add = (id, key, by = 1) => {
        const c = counts.get(String(id));
        if (c) c[key] = (c[key] || 0) + by;
    };
    const keepMax = (id, key, n) => {
        const c = counts.get(String(id));
        if (c) c[key] = Math.max(c[key] || 0, n);
    };
    const position = new Map(players.map(p => [String(p._id), p.position]));

    const pairs = new Map();
    const months = new Map();
    const thisMonth = monthOf(now);
    for (const m of [...matches].sort((a, b) => new Date(a.kickoff) - new Date(b.kickoff))) {
        const teamA = (m.teamA || []).map(String);
        const teamB = (m.teamB || []).map(String);
        for (const s of m.stats || []) {
            add(s.player, 'goals', s.goals || 0);
            if ((s.goals || 0) >= 3) add(s.player, 'hatTrick');
        }
        if (m.ratingsFinalized && m.mvp) add(m.mvp, 'potm');
        // A keeper whose team let nothing in.
        const sides = [[teamA, m.score?.b ?? 0], [teamB, m.score?.a ?? 0]];
        for (const [team, against] of sides) {
            if (against === 0) for (const id of team) if (position.get(id) === 'GK') add(id, 'cleanSheet');
            for (let i = 0; i < team.length; i++) for (let j = i + 1; j < team.length; j++) {
                const k = [team[i], team[j]].sort().join(':');
                pairs.set(k, (pairs.get(k) || 0) + 1);
            }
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
    for (const poll of polls) {
        if (poll.type === 'team' && poll.auto) for (const id of poll.winners || []) add(id, 'totw');
        if (poll.type === 'weekly' && !poll.isActive && poll.winner) add(poll.winner, 'potw');
        if (poll.type === 'monthly' && !poll.isActive && poll.winner) add(poll.winner, 'potmo');
    }
    for (const p of players) {
        keepMax(p._id, 'matches', p.stats?.matches || 0);
        keepMax(p._id, 'streak', p.streaks?.bestAttendance || 0);
        keepMax(p._id, 'unbeaten', p.streaks?.bestUnbeaten || 0);
    }
    return counts;
};

/** Counts everyone's badges again, saves them, and tells players about new ones (never on the first count). */
export const refreshBadges = async (now = new Date()) => {
    const [players, matches, polls] = await Promise.all([
        Player.find().select('position stats streaks earned badgesCounted').lean(),
        Match.find({ status: 'completed' }).select('kickoff teamA teamB score stats mvp ratingsFinalized rsvps').lean(),
        Poll.find({ type: { $in: ['team', 'weekly', 'monthly'] }, isActive: false }).select('type auto isActive winner winners').lean()
    ]);
    const counts = countAchievements(players, matches, polls, now);
    const ops = [];
    const news = [];
    for (const p of players) {
        const had = new Map((p.earned || []).map(e => [e.key, e]));
        const earned = [];
        const fresh = [];
        for (const key of Object.keys(BADGES)) {
            const n = counts.get(String(p._id))?.[key] || 0;
            const old = had.get(key);
            // Never taken away: keep the best step reached.
            const tier = Math.max(tierFor(key, n), old?.tier || 0);
            if (!tier) continue;
            const isNew = !old || tier > old.tier;
            earned.push({ key, tier, n: Math.max(n, old?.n || 0), at: isNew ? now : old.at });
            if (isNew) fresh.push(key);
        }
        const same = earned.length === (p.earned || []).length && earned.every(e => {
            const o = had.get(e.key);
            return o && o.tier === e.tier && o.n === e.n;
        });
        if (same && p.badgesCounted) continue;
        ops.push({ updateOne: { filter: { _id: p._id }, update: { $set: { earned, badgesCounted: true } } } });
        if (p.badgesCounted && fresh.length) news.push({ id: String(p._id), fresh });
    }
    if (ops.length) await Player.bulkWrite(ops);
    for (const { id, fresh } of news) {
        const title = fresh.length === 1 ? `New badge: ${BADGES[fresh[0]].name} 🏅` : `${fresh.length} new badges 🏅`;
        notifyPlayers([id], { title, body: 'Tap to see it on your profile.', url: '/me' }).catch(() => {});
    }
    return news.length;
};

/** What a profile shows: best first (gold before bronze), then the order above. */
export const shownBadges = (p) => {
    const order = Object.keys(BADGES);
    return (p.earned || [])
        .filter(e => BADGES[e.key])
        .map(({ key, tier, n }) => ({ key, tier, n }))
        .sort((a, b) => b.tier - a.tier || order.indexOf(a.key) - order.indexOf(b.key));
};
