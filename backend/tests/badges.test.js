import { describe, it, expect } from '@jest/globals';
import { LEVEL_OVERALL, levelOf, tierOf } from '../services/ratingService.js';
import { BADGES, SECTIONS, countAchievements, medalProgress, shownBadges, tierFor } from '../services/badgeService.js';

/** Rating tiers, and the medals on a player's crest. No database needed. */
describe('tiers', () => {
    it('splits each level into three steps, 15 in all', () => {
        expect(tierOf(40)).toBe(1);
        expect(tierOf(55.9)).toBe(3);
        expect(tierOf(56)).toBe(4);
        expect(tierOf(80)).toBe(15);
        expect(tierOf(95)).toBe(15);
        for (let o = 45; o <= 85; o += 0.5) expect(Math.ceil(tierOf(o) / 3)).toBe(levelOf(o));
    });
    it('puts a locked level on its middle step', () => {
        for (const [level, overall] of Object.entries(LEVEL_OVERALL)) expect(tierOf(overall)).toBe((level - 1) * 3 + 2);
    });
});

const id = (n) => `p${n}`;
const players = [
    { _id: id(1), position: 'FWD', stats: { matches: 26, wins: 12 }, streaks: { bestAttendance: 6, bestUnbeaten: 2 } },
    { _id: id(2), position: 'GK', stats: { matches: 3 }, streaks: {} },
    { _id: id(3), position: 'MID', stats: { matches: 3 }, streaks: {} },
    { _id: id(4), position: 'DEF', stats: { matches: 3 }, streaks: {} }
];
const match = (day, extra) => ({
    kickoff: new Date(`2026-10-${String(day).padStart(2, '0')}T17:00:00Z`),
    teamA: [id(1), id(2)], teamB: [id(3), id(4)], score: { a: 2, b: 0 }, stats: [], rsvps: [], ...extra
});

describe('medals', () => {
    const matches = [
        match(3, { stats: [{ player: id(1), goals: 3 }], mvp: id(1), ratingsFinalized: true,
            playerRatings: [{ player: id(1), score: 72 }, { player: id(3), score: 69 }],
            attendance: [{ player: id(1), state: 'on_time' }, { player: id(2), state: 'late', dispute: { state: 'accepted' } }, { player: id(3), state: 'late' }],
            kudos: [{ from: id(2), to: id(1), sticker: 'spirit' }, { from: id(3), to: id(1), sticker: 'pass' }], paid: [id(1)],
            rsvps: [{ player: id(3), status: 'in', at: new Date('2026-10-01') }, { player: id(1), status: 'in', at: new Date('2026-10-02') }] }),
        match(10, { stats: [{ player: id(3), goals: 1 }], score: { a: 0, b: 1 } }),
        match(17, { stats: [{ player: id(1), goals: 2 }], mvp: id(4), ratingsFinalized: false })
    ];
    const counts = countAchievements(players, matches, new Date('2026-12-06'));

    it('counts attacking: goals, braces, hat-tricks and top scorer of a finished month', () => {
        expect(counts.get(id(1))).toMatchObject({ goals: 5, braces: 2, hatTrick: 1, topScorer: 1 });
    });
    it('counts winning, with the longest run of wins', () => {
        expect(counts.get(id(1))).toMatchObject({ wins: 12, winRun: 1 });
        expect(counts.get(id(3)).winRun).toBe(1);
    });
    it('counts defending only for keepers', () => {
        expect(counts.get(id(2))).toMatchObject({ cleanSheet: 2, keeperMatches: 3 });
        expect(counts.get(id(4)).cleanSheet).toBeUndefined();
    });
    it('counts commitment and team spirit', () => {
        expect(counts.get(id(1))).toMatchObject({ onTime: 1, kudos: 2, paid: 1, duo: 3, matches: 26, streak: 6, fullMonth: 1 });
        expect(counts.get(id(2)).onTime).toBe(1);
        expect(counts.get(id(3))).toMatchObject({ quick: 1 });
        expect(counts.get(id(3)).onTime).toBeUndefined();
    });
    it('counts each sticker on its own, so getting the same one often earns its badge', () => {
        expect(counts.get(id(1))).toMatchObject({ kudosSpirit: 1, kudosPass: 1 });
        expect(counts.get(id(1)).kudosWorker).toBeUndefined();
        expect([2, 3, 8, 60].map(n => tierFor('kudosSpirit', n))).toEqual([0, 1, 2, 6]);
    });
    it('counts form from finished rounds: Player of the Match and ratings of 7.0 or more', () => {
        expect(counts.get(id(1))).toMatchObject({ potm: 1, rated7: 1 });
        expect(counts.get(id(3)).rated7).toBeUndefined();
        expect(counts.get(id(4)).potm).toBeUndefined();
    });

    it('has six tiers for every medal, and every medal in one of six sections', () => {
        for (const b of Object.values(BADGES)) {
            expect(b.steps).toHaveLength(6);
            expect([...b.steps].sort((a, c) => a - c)).toEqual(b.steps);
        }
        expect(Object.keys(SECTIONS)).toEqual(['attacking', 'winning', 'defending', 'commitment', 'spirit', 'form']);
        expect(Object.values(SECTIONS).flat().sort()).toEqual(Object.keys(BADGES).sort());
    });
    it('goes bronze at 10 goals, silver at 20, up to legend at 100', () => {
        expect([9, 10, 20, 30, 50, 75, 100].map(n => tierFor('goals', n))).toEqual([0, 1, 2, 3, 4, 5, 6]);
    });
    it('shows only earned medals to others, and progress on every medal to the player', () => {
        const p = { earned: [{ key: 'goals', tier: 1, n: 12 }, { key: 'wins', tier: 0, n: 3 }, { key: 'oldOne', tier: 3, n: 1 }] };
        expect(shownBadges(p)).toEqual([{ key: 'goals', tier: 1, n: 12, next: 20 }]);
        const all = medalProgress(p);
        expect(all).toHaveLength(Object.keys(BADGES).length);
        expect(all.find(m => m.key === 'wins')).toEqual({ key: 'wins', tier: 0, n: 3, next: 5 });
        expect(all.find(m => m.key === 'paid')).toEqual({ key: 'paid', tier: 0, n: 0, next: 5 });
    });
});
