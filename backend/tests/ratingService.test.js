import { describe, it, expect } from '@jest/globals';
import {
    assignRatings, computeRatings, eloDeltas, eloToSkill, hasConcern, learnSkills, levelOf, nextOverall,
    raterWeights, robustMean, startSkills, stepTowards, tapToAttr, weekOf, ANSWER, MIN_RATERS
} from '../services/ratingService.js';

const allScores = (s) => ({ pace: s, attack: s, passing: s, defence: s, physical: s });

describe('robustMean', () => {
    it('uses the median for small samples, so one extreme value is ignored', () => {
        expect(robustMean([60, 62, 99])).toBe(62);
    });

    it('trims the extremes for larger samples', () => {
        const withOutliers = robustMean([1, 60, 61, 62, 63, 64, 99]);
        expect(withOutliers).toBeGreaterThan(59);
        expect(withOutliers).toBeLessThan(64);
    });

    it('returns null when empty', () => {
        expect(robustMean([])).toBeNull();
    });
});

describe('Below / Average / Above answers', () => {
    const answers = (...taps) => taps.map((t, i) => ({ rater: `r${i}`, scores: allScores(t) }));

    it('counts old 1-5 taps as the nearest answer', () => {
        expect([1, 2, 3, 4, 5].map(tapToAttr)).toEqual([53, 53, 65, 77, 77]);
    });

    it('moves a skill towards what teammates said, more the more of them there are', () => {
        const at65 = { ...startSkills(), pace: 65 };
        // Four voters: a fifth of the way, times 4 / (4 + 2).
        expect(learnSkills(at65, answers(4, 4, 4, 4)).pace).toBeCloseTo(65 + 0.2 * (4 / 6) * 12);
        expect(learnSkills(at65, answers(3, 3, 3, 3)).pace).toBe(65);
        // One "below" among four is softened; two make a bigger dent.
        const one = learnSkills(at65, answers(2, 3, 3, 3)).pace;
        const two = learnSkills(at65, answers(2, 2, 3, 3)).pace;
        expect(one).toBeLessThan(65);
        expect(one).toBeGreaterThan(64.5);
        expect(two).toBeLessThan(one);
        // A skill nobody answered doesn't move.
        expect(learnSkills(at65, [{ rater: 'r', scores: { attack: 4 } }]).pace).toBe(65);
    });

    it('settles where the answers point, and never beyond', () => {
        let s = startSkills();
        for (let i = 0; i < 60; i++) s = learnSkills(s, answers(4, 4, 4, 4));
        expect(Math.round(s.attack)).toBe(ANSWER.above);
    });

    it('lets raters who keep disagreeing with everyone count for less', () => {
        const ratings = ['x', 'y', 'z'].flatMap(ratee => ['a', 'b', 'c', 'd'].map(rater => ({ rater, ratee, scores: allScores(rater === 'd' ? 2 : 4) })));
        const weight = raterWeights(ratings);
        expect(weight('a')).toBe(1);
        expect(weight('d')).toBeLessThan(0.7);
    });
});

describe('hasConcern', () => {
    const m = (noPlayAgain, votes = 4) => ({ noPlayAgain, votes });

    it('needs at least 3 such answers', () => {
        expect(hasConcern([m(2)])).toBe(false);
        expect(hasConcern([m(2), m(1, 3)])).toBe(true);
    });

    it('does not flag when most people are happy', () => {
        expect(hasConcern([m(3), m(0), m(0), m(0)])).toBe(false);
    });
});

describe('Elo', () => {
    const base = { eloOf: () => 1000, matchesOf: () => 20 };

    it('winners gain exactly what losers lose when teams are even', () => {
        const d = eloDeltas({ ...base, teamA: ['a1', 'a2'], teamB: ['b1', 'b2'], scoreA: 3, scoreB: 2 });
        expect(d.get('a1')).toBeCloseTo(10);
        expect(d.get('b1')).toBeCloseTo(-10);
    });

    it('a big win moves ratings more than a narrow one', () => {
        const narrow = eloDeltas({ ...base, teamA: ['a'], teamB: ['b'], scoreA: 1, scoreB: 0 }).get('a');
        const big = eloDeltas({ ...base, teamA: ['a'], teamB: ['b'], scoreA: 8, scoreB: 0 }).get('a');
        expect(big).toBeGreaterThan(narrow);
    });

    it('beating a stronger team is worth more', () => {
        const eloOf = (id) => (id.startsWith('b') ? 1200 : 1000);
        const upset = eloDeltas({ eloOf, matchesOf: () => 20, teamA: ['a'], teamB: ['b'], scoreA: 1, scoreB: 0 }).get('a');
        expect(upset).toBeGreaterThan(10);
    });

    it('maps 1000 to 60', () => {
        expect(eloToSkill(1000)).toBe(60);
        expect(eloToSkill(1080)).toBe(70);
    });
});

describe('computeRatings', () => {
    const maxSelf = { pace: 99, attack: 99, passing: 99, defence: 99, physical: 99, goalkeeping: 99 };
    const steady = (value) => Object.fromEntries(['pace', 'attack', 'passing', 'defence', 'physical', 'goalkeeping'].map(a => [a, value]));

    it('a self-rating of 99 alone cannot reach the top, and goalkeeping starts at 50', () => {
        const r = computeRatings({ skills: startSkills(maxSelf) });
        expect(r.overall).toBeLessThanOrEqual(76);
        expect(r.attrs.goalkeeping).toBe(50);
        expect(r.provisional).toBe(true);
        expect(computeRatings({ skills: startSkills(maxSelf), raterCount: MIN_RATERS }).provisional).toBe(false);
    });

    it('settles on the level the answers describe', () => {
        const settled = (answer, attendance = 1, elo = 1000) => computeRatings({ skills: steady(answer), elo, matches: 20, attendance }).overall;
        expect([settled(ANSWER.below), settled(ANSWER.average), settled(ANSWER.above)]).toEqual([57, 67, 77]);
        expect([settled(ANSWER.below), settled(ANSWER.average), settled(ANSWER.above)].map(levelOf)).toEqual([2, 3, 5]);
        // Coming to every match is worth 3 points; coming to half, 1.5.
        expect(settled(ANSWER.average) - settled(ANSWER.average, 0)).toBe(3);
        expect(settled(ANSWER.average, 0.5)).toBe(66);
        // A long losing streak (Elo 800) costs at most 5 points.
        expect(settled(ANSWER.above) - settled(ANSWER.above, 1, 800)).toBe(5);
    });

    it('the organizer adjustment fades out over 5 matches', () => {
        const fresh = computeRatings({ matches: 2, adjustment: { value: 5, matchesAtSet: 2 } });
        const faded = computeRatings({ matches: 7, adjustment: { value: 5, matchesAtSet: 2 } });
        expect(fresh.overall - computeRatings({ matches: 2 }).overall).toBe(5);
        expect(faded.overall).toBe(computeRatings({ matches: 7 }).overall);
    });
});

describe('nextOverall and weeks', () => {
    it('rises up to 3 per match but falls at most 3 in a week', () => {
        expect(nextOverall(65, 65, 80)).toBe(68);
        expect(nextOverall(65, 65, 50)).toBe(62);
        // Second bad match in the same week: already 3 below the week's start, so no further.
        expect(nextOverall(62, 65, 50)).toBe(62);
        expect(nextOverall(62, 65, 70)).toBe(65);
    });

    it('starts weeks on Saturday, Cairo time', () => {
        expect(weekOf('2026-12-04T18:00:00Z')).toBe('2026-11-28'); // Friday 8 pm
        expect(weekOf('2026-12-05T10:00:00Z')).toBe('2026-12-05'); // Saturday
        expect(weekOf('2026-12-04T22:30:00Z')).toBe('2026-12-05'); // already Saturday in Cairo
    });
});

describe('stepTowards', () => {
    it('moves at most 3 points at a time', () => {
        expect(stepTowards(60, 80)).toBe(63);
        expect(stepTowards(60, 50)).toBe(57);
        expect(stepTowards(60, 61)).toBe(61);
    });
});

describe('assignRatings', () => {
    it('everyone rates 4 others and is rated by 4, never themselves', () => {
        const ids = Array.from({ length: 10 }, (_, i) => `p${i}`);
        const tasks = assignRatings(ids, 4);
        const received = new Map();
        for (const t of tasks) {
            expect(t.ratees).toHaveLength(4);
            expect(t.ratees).not.toContain(t.rater);
            expect(new Set(t.ratees).size).toBe(4);
            for (const r of t.ratees) received.set(r, (received.get(r) || 0) + 1);
        }
        expect([...received.values()].every(n => n === 4)).toBe(true);
    });

    it('only asks the voters, and still shares the ratings out evenly over everyone', () => {
        const ids = Array.from({ length: 10 }, (_, i) => `p${i}`);
        for (let round = 0; round < 50; round++) {
            const tasks = assignRatings(ids, 5, { voters: ids.slice(0, 6) });
            expect(tasks.map(t => t.rater).sort()).toEqual(ids.slice(0, 6));
            const received = new Map(ids.map(id => [id, 0]));
            for (const t of tasks) {
                expect(new Set(t.ratees).size).toBe(5);
                expect(t.ratees).not.toContain(t.rater);
                for (const r of t.ratees) received.set(r, received.get(r) + 1);
            }
            expect(Math.max(...received.values()) - Math.min(...received.values())).toBeLessThanOrEqual(1);
        }
        expect(assignRatings(ids, 5, { voters: [] })).toEqual([]);
    });

    it('handles tiny matches', () => {
        const tasks = assignRatings(['a', 'b', 'c'], 4);
        expect(tasks.every(t => t.ratees.length === 2)).toBe(true);
    });
});
