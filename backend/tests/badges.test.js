import { describe, it, expect } from '@jest/globals';
import { LEVEL_OVERALL, levelOf, tierOf } from '../services/ratingService.js';
import { countAchievements, BADGES } from '../services/badgeService.js';
import { nameTeams } from '../services/teamNames.js';

/** Tiers (three steps per level), badges, and team names. No database needed. */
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
    { _id: id(1), position: 'FWD', stats: { matches: 26 }, streaks: { bestAttendance: 6, bestUnbeaten: 2 } },
    { _id: id(2), position: 'GK', stats: { matches: 3 }, streaks: {} },
    { _id: id(3), position: 'MID', stats: { matches: 3 }, streaks: {} },
    { _id: id(4), position: 'DEF', stats: { matches: 3 }, streaks: {} }
];
const match = (day, extra) => ({
    kickoff: new Date(`2026-10-${String(day).padStart(2, '0')}T17:00:00Z`),
    teamA: [id(1), id(2)], teamB: [id(3), id(4)], score: { a: 2, b: 0 }, stats: [], rsvps: [], ...extra
});

describe('badges', () => {
    const matches = [
        match(3, { stats: [{ player: id(1), goals: 3 }], mvp: id(1), ratingsFinalized: true,
            rsvps: [{ player: id(3), status: 'in', at: new Date('2026-10-01') }, { player: id(1), status: 'in', at: new Date('2026-10-02') }] }),
        match(10, { stats: [{ player: id(3), goals: 1 }], score: { a: 0, b: 1 } }),
        match(17, { stats: [{ player: id(1), goals: 1 }], mvp: id(4), ratingsFinalized: false })
    ];
    const polls = [
        { type: 'team', auto: true, winners: [id(1), id(3)] },
        { type: 'weekly', isActive: false, winner: id(3) },
        { type: 'weekly', isActive: true, winner: id(4) }
    ];
    const counts = countAchievements(players, matches, polls, new Date('2026-12-06'));

    it('counts goals, hat-tricks, Player of the Match and top scorer of a finished month', () => {
        expect(counts.get(id(1))).toMatchObject({ goals: 4, hatTrick: 1, potm: 1, topScorer: 1, matches: 26, streak: 6 });
        // Player of the Match only counts once the rating round is over.
        expect(counts.get(id(4)).potm).toBeUndefined();
    });
    it('gives a clean sheet only to a keeper whose team let nothing in', () => {
        expect(counts.get(id(2)).cleanSheet).toBe(2);
        expect(counts.get(id(4)).cleanSheet).toBeUndefined();
    });
    it('counts awards, the first "I\'m in", teammates together and full months', () => {
        expect(counts.get(id(1)).totw).toBe(1);
        expect(counts.get(id(3))).toMatchObject({ totw: 1, potw: 1, quick: 1, duo: 3, fullMonth: 1 });
        // An open vote has no winner yet.
        expect(counts.get(id(4)).potw).toBeUndefined();
    });
    it('has three steps for every badge', () => {
        for (const b of Object.values(BADGES)) expect(b.steps).toHaveLength(3);
    });
});

describe('team names', () => {
    const fast = { style: 'rocket', attrs: { pace: 75, attack: 60, passing: 60, defence: 60, physical: 60 } };
    const wall = { style: 'wall', attrs: { pace: 60, attack: 60, passing: 60, defence: 76, physical: 62 } };
    it('takes the most common crest and the strongest skill', () => {
        expect(nameTeams([fast, fast, wall], [wall, wall, fast])).toEqual({
            a: { animal: 'rocket', trait: 'pace' },
            b: { animal: 'wall', trait: 'defence' }
        });
    });
    it('never gives both sides the same name', () => {
        const names = nameTeams([fast, fast], [fast, fast]);
        expect(names.a).not.toEqual(names.b);
        expect(names.b.animal).toBe('rocket');
    });
    it('has no name without players', () => {
        expect(nameTeams([], [fast])).toBeNull();
    });
});

describe('Player of the Match podium', () => {
    it('ranks by votes, then goals, and keeps at most three', async () => {
        const { mvpRanking } = await import('../services/mvp.js');
        const v = (f) => ({ voter: 'x', for: f });
        const match = { mvpVotes: [v('a'), v('b'), v('a'), v('c'), v('d'), v('b'), v('a')], stats: [{ player: 'c', goals: 2 }, { player: 'd', goals: 0 }] };
        expect(mvpRanking(match)).toEqual([{ player: 'a', votes: 3 }, { player: 'b', votes: 2 }, { player: 'c', votes: 1 }]);
        expect(mvpRanking({ mvpVotes: [v('a')] })).toEqual([{ player: 'a', votes: 1 }]);
        expect(mvpRanking({})).toEqual([]);
    });
});
