import { describe, it, expect } from '@jest/globals';
import {
    SOFT_FLOOR, SOFT_GAP, summarizeVotes,
    ATTENDANCE_BONUS, ATTENDANCE_RAMP, MAX_STEP_PER_MATCH, adjustmentAt, attendanceScore, matchEffect, replayOverall, resultsWeight
} from '../services/ratingService.js';

const all = (n) => ({ pace: n, attack: n, passing: n, defence: n, physical: n, goalkeeping: n });
const effects = (total) => ({ result: total, skills: 0, attendance: 0, adjustment: 0, total });
const game = (total, week = 'w1') => ({ kind: 'match', week, effects: effects(total) });

describe('matchEffect: one match, itemized', () => {
    it('is worth what the result moved, weighted by how many matches were played', () => {
        expect(resultsWeight(1)).toBeCloseTo(0.04);
        expect(resultsWeight(5)).toBeCloseTo(0.2);
        expect(resultsWeight(9)).toBeCloseTo(0.2);
        // A 40-point Elo loss on the 2nd match: 40 / 8 * 0.08
        expect(matchEffect({ resultDelta: -40, matchesAfter: 2 }).result).toBeCloseTo(-0.4);
    });

    it("takes this match's skill changes only, for the share that skills carry", () => {
        const e = matchEffect({ matchesAfter: 10, skillsBefore: all(60), skillsAfter: { ...all(60), pace: 66 } });
        expect(e.skills).toBeCloseTo(0.8 * (6 / 6)); // mean +1 point, 80% of the rating
        expect(matchEffect({ matchesAfter: 10 }).skills).toBe(0); // votes not counted yet
    });

    it('moves attendance only by what this match changed', () => {
        expect(matchEffect({ matchesAfter: 3, attendanceBefore: 1, attendanceAfter: 1 }).attendance).toBe(0);
        expect(matchEffect({ matchesAfter: 3, attendanceBefore: 1, attendanceAfter: 0.5 }).attendance).toBeCloseTo(-ATTENDANCE_BONUS / 2);
    });

    it('adds up, and fades an older correction one step a match', () => {
        const adjustment = { value: 5, matchesAtSet: 4 };
        expect(adjustmentAt(adjustment, 3)).toBe(0);
        expect(adjustmentAt(adjustment, 4)).toBe(5);
        expect(adjustmentAt(adjustment, 9)).toBe(0);
        const e = matchEffect({ resultDelta: 16, matchesAfter: 6, adjustment, skillsBefore: all(60), skillsAfter: all(60) });
        expect(e.adjustment).toBeCloseTo(-1);
        expect(e.total).toBeCloseTo(e.result + e.skills + e.attendance + e.adjustment);
    });
});

describe('attendance is scaled, so the first match cannot give the whole bonus', () => {
    it('counts for a fraction while there are few matches to judge by', () => {
        expect(attendanceScore(0, 0)).toBe(0);
        // Played the only match there was: not +0.3, but a fifth of it.
        const first = matchEffect({ matchesAfter: 1, attendanceBefore: 0, attendanceAfter: attendanceScore(1, 1) }).attendance;
        expect(first).toBeCloseTo(ATTENDANCE_BONUS / ATTENDANCE_RAMP);
        expect(first).toBeLessThan(1);
    });

    it('grows with every match played and reaches the full bonus at the ramp', () => {
        const steps = [1, 2, 3, 4, 5].map(n => attendanceScore(n, n));
        expect(steps).toEqual([...steps].sort((a, b) => a - b));
        expect(steps[4]).toBe(1);
        expect(attendanceScore(8, 8)).toBe(1);
    });

    it('still depends on how many of the matches were played', () => {
        expect(attendanceScore(3, 6)).toBeCloseTo(0.5);
        expect(attendanceScore(1, 2)).toBeCloseTo(0.5 * 0.4);
        expect(attendanceScore(2, 2)).toBeLessThan(attendanceScore(5, 5));
    });
});

describe('replayOverall: earlier matches do not carry into the next one', () => {
    it('drops what the per-match limit held back', () => {
        const { lines, overall } = replayOverall(70, [game(-10, 'w1'), game(-1, 'w2')]);
        expect(lines[0]).toMatchObject({ from: 70, to: 67, limited: true });
        // The 7 points held back from the first match are gone: the second only moves by its own -1.
        expect(lines[1]).toMatchObject({ from: 67, to: 66, limited: false });
        expect(overall).toBe(66);
    });

    it('limits falls to one step a week, and the next week starts fresh', () => {
        const { lines } = replayOverall(70, [game(-2, 'w1'), game(-2, 'w1'), game(-2, 'w2')]);
        expect(lines.map(l => [l.from, l.to])).toEqual([[70, 68], [68, 67], [67, 65]]);
        const hard = replayOverall(70, [game(-3, 'w1'), game(-3, 'w1')]).lines;
        expect(hard[1]).toMatchObject({ from: 67, to: 67, limited: true });
    });

    it('never rises or falls more than the step in one match', () => {
        for (const total of [-50, -4, 4, 50]) {
            const { lines } = replayOverall(70, [game(total)]);
            expect(Math.abs(lines[0].to - 70)).toBeLessThanOrEqual(MAX_STEP_PER_MATCH);
        }
    });

    it('a locked level holds until released, then carries on from the level', () => {
        const { lines, overall } = replayOverall(70, [
            game(-2, 'w1'), { kind: 'level', to: 65 }, game(-3, 'w2'), { kind: 'release' }, game(2, 'w3')
        ]);
        expect(lines.map(l => [l.from, l.to])).toEqual([[70, 68], [65, 67]]);
        expect(overall).toBe(67);
    });

    it('is the same every time it is run', () => {
        const events = [game(1.5), game(-2.25, 'w2'), game(0.5, 'w2')];
        expect(replayOverall(60, events)).toEqual(replayOverall(60, events));
    });
});

describe('softening votes that are far from the others', () => {
    const level = (rater, bar) => ({ rater, levels: all(bar), from: all(70) });
    const said = (votes) => summarizeVotes(all(70), votes);

    it('leaves a vote within the gap alone', () => {
        expect(SOFT_GAP).toBe(20);
        // Three voters at 70 and one 18 points higher (1.8 on the 0-10 scale): honest disagreement, nobody is softened.
        const summary = said([level('a', 70), level('b', 70), level('c', 70), level('d', 88)]);
        expect(summary.softened).toBe(0);
        expect(summary.said.pace).toBeCloseTo((70 * 3 + 88) / 4);
        // One point past the gap is softened, but only a little.
        expect(said([level('a', 70), level('b', 70), level('c', 70), level('d', 91)]).softened).toBe(1);
    });

    it('softens a vote beyond the gap, but never below the floor and never to zero', () => {
        const summary = said([level('a', 70), level('b', 70), level('c', 70), level('d', 70 + SOFT_GAP + 30)]);
        expect(summary.softened).toBe(1);
        // Counted for less, but it still pulls: the result lies between the others and the far vote.
        expect(summary.said.pace).toBeGreaterThan(70);
        expect(summary.said.pace).toBeLessThan((70 * 3 + 115) / 4);
        expect(SOFT_FLOOR).toBeGreaterThan(0);
    });
});
