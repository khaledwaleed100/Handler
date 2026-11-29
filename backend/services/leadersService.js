/**
 * Season awards table: top scorers, most Player of the Match wins and best attendance,
 * counted from completed matches.
 */
import Match from '../models/Match.js';
import Player from '../models/Player.js';
import { publicPlayer } from './views.js';

export const PERIODS = ['month', 'season', 'all'];
const TOP = 5;

/** Month = this calendar month, season = this calendar year, all = everything. */
export const periodStart = (period, now = new Date()) => {
    if (period === 'month') return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    if (period === 'season') return new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
    return null;
};

/** Per-player totals. Someone marked a no-show didn't play that match. */
export const tally = (matches) => {
    const totals = new Map();
    const of = (id) => {
        const key = String(id);
        if (!totals.has(key)) totals.set(key, { playerId: key, played: 0, goals: 0, mvp: 0 });
        return totals.get(key);
    };
    for (const m of matches) {
        const absent = new Set((m.attendance || []).filter(a => a.state === 'no_show').map(a => String(a.player)));
        for (const id of [...(m.teamA || []), ...(m.teamB || [])]) if (!absent.has(String(id))) of(id).played += 1;
        for (const s of m.stats || []) of(s.player).goals += s.goals || 0;
        if (m.ratingsFinalized && m.mvp) of(m.mvp).mvp += 1;
    }
    return [...totals.values()];
};

const top = (totals, key) => totals
    .filter(t => t[key] > 0)
    // Equal totals: whoever needed fewer matches ranks first (for attendance they're the same).
    .sort((a, b) => b[key] - a[key] || a.played - b.played || a.playerId.localeCompare(b.playerId))
    .slice(0, TOP)
    .map(t => ({ playerId: t.playerId, value: t[key], played: t.played }));

export const leaders = async (period) => {
    const start = periodStart(period);
    const matches = await Match.find({ status: 'completed', ...(start ? { kickoff: { $gte: start } } : {}) })
        .select('teamA teamB stats attendance mvp ratingsFinalized').lean();
    const members = await Player.find();
    const cards = new Map(members.map(p => [String(p._id), publicPlayer(p)]));
    // People who left the group drop off the table.
    const totals = tally(matches).filter(t => cards.has(t.playerId));
    const lists = { scorers: top(totals, 'goals'), mvps: top(totals, 'mvp'), attendance: top(totals, 'played') };
    const shown = [...new Set(Object.values(lists).flat().map(r => r.playerId))];
    return { period, totalMatches: matches.length, ...lists, players: Object.fromEntries(shown.map(id => [id, cards.get(id)])) };
};
