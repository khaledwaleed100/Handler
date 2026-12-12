import { describe, it, expect } from '@jest/globals';
import {
    MAX_SKILL_STEP, MAX_STEP_PER_MATCH, applySummary, computeRatings, learnSkills, nextOverall, summarizeVotes
} from '../services/ratingService.js';

const all = (n) => ({ pace: n, attack: n, passing: n, defence: n, physical: n, goalkeeping: n });
const honest = (rater) => ({ rater, levels: all(70), from: all(70) });
/** One voter drags four bars to the floor. */
const hostile = { rater: 'x', levels: { ...all(70), pace: 25, attack: 25, passing: 25, defence: 25 }, from: all(70) };
const panel = (size) => [hostile, ...Array.from({ length: size - 1 }, (_, i) => honest(`h${i}`))];
const overallOf = (skills) => computeRatings({ skills, matches: 10, raterCount: 4 }).overall;

describe('one hostile vote', () => {
    for (const size of [1, 2, 3, 4]) {
        it(`with ${size} voter(s) moves no skill or overall past the limit`, () => {
            const before = all(70);
            const after = learnSkills(before, panel(size));
            for (const a of Object.keys(before)) expect(before[a] - after[a]).toBeLessThanOrEqual(MAX_SKILL_STEP);
            const shown = nextOverall(overallOf(before), overallOf(before), overallOf(after));
            expect(overallOf(before) - shown).toBeLessThanOrEqual(MAX_STEP_PER_MATCH);
        });
    }

    it('counts for less than an honest vote when others disagree with it', () => {
        const after = learnSkills(all(70), panel(2));
        // A plain average of 25 and 70 would pull towards 47.5; the far-off vote is softened.
        expect(summarizeVotes(all(70), panel(2)).said.pace).toBeGreaterThan(50);
        expect(70 - after.pace).toBeLessThan(MAX_SKILL_STEP);
    });

    it('is softened, never thrown away', () => {
        const summary = summarizeVotes(all(70), panel(4));
        expect(summary.softened).toBe(1);
        expect(summary.said.pace).toBeLessThan(70);
    });
});

describe('fewer voters count less', () => {
    const up = (size) => Array.from({ length: size }, (_, i) => ({ rater: `u${i}`, levels: all(76), from: all(70) }));
    it('moves further with four voters than with one', () => {
        const one = learnSkills(all(70), up(1)).pace - 70;
        const four = learnSkills(all(70), up(4)).pace - 70;
        expect(one).toBeGreaterThan(0);
        expect(four).toBeGreaterThan(one * 1.5);
    });
});

describe('match summaries', () => {
    it('hold no voter identity and replay to the same skills', () => {
        const summary = summarizeVotes(all(70), panel(4));
        expect(JSON.stringify(summary)).not.toMatch(/"x"|h0|rater/);
        expect(applySummary(all(70), summary)).toEqual(learnSkills(all(70), panel(4)));
    });

    it('give a match rating from all the votes', () => {
        const summary = summarizeVotes(all(70), [honest('a'), honest('b'), honest('c')]);
        expect(summary.score).toBeCloseTo(70);
        expect(summary.votes).toBe(3);
    });

    it('keep the old maths for matches rated before the new rules', () => {
        const votes = [{ rater: 'a', levels: all(25) }];
        expect(learnSkills(all(70), votes).pace).toBeGreaterThan(64);
        const legacy = summarizeVotes(all(70), votes, { legacy: true });
        expect(applySummary(all(70), legacy).pace).toBeCloseTo(70 + 0.35 * (25 - 70));
    });
});
