import { describe, it, expect } from '@jest/globals';
import * as R from '../services/ratingService.js';
import { AWARD_MIN_SCORE, matchRatings, podium } from '../services/matchRatings.js';
import { ATTRIBUTES } from '../models/Player.js';

/**
 * The scenarios the rating audit found problems in, each as a check. They run the real functions in the
 * order recomputeStandings uses them (no database), so they stay valid whatever the numbers are tuned to.
 */
const all = (v) => Object.fromEntries(ATTRIBUTES.map(a => [a, v]));
const rep = (n, v) => Array.from({ length: n }, () => v);
const mean = (list) => list.reduce((t, x) => t + x, 0) / list.length;
const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** One voter's bar vote about a player standing at `skills`: every bar moved by `move`. */
const vote = (skills, move, rater = 'r') => {
    const from = Object.fromEntries(ATTRIBUTES.map(a => [a, R.clamp(Math.round(skills[a]), R.BAR_MIN, R.BAR_MAX)]));
    return { rater, from, levels: Object.fromEntries(ATTRIBUTES.map(a => [a, R.clamp(from[a] + move, R.BAR_MIN, R.BAR_MAX)])) };
};
const summarize = (skills, moves) => R.summarizeVotes(skills, moves.map((m, i) => vote(skills, m, 'r' + i)), { v3: true });

describe('F1 the match rating is how voters moved the bars, not where the bars stand', () => {
    it('gives the player of the match to the one who improved, not to the highest-rated', () => {
        const star = summarize(all(85), rep(4, 0));
        const improver = summarize(all(60), rep(4, 12));
        expect(star.score).toBe(R.ANSWER.average);                 // "no different" is an average match
        expect(improver.score).toBe(R.ANSWER.average + 12);
        const ratings = matchRatings([{ player: 'star', ...star }, { player: 'improver', ...improver }]);
        expect(podium(ratings, [])[0]).toBe('improver');
    });

    it('is not lifted by a goalkeeping bar that was already high', () => {
        const keeper = { ...all(60), goalkeeping: 85 };
        expect(summarize(keeper, rep(4, 0)).score).toBe(summarize(all(60), rep(4, 0)).score);
    });
});

describe('F4 one voter, or two friends, cannot drag a rating', () => {
    const skills = all(60);
    const after = (moves) => R.applySummary(skills, summarize(skills, moves)).pace - 60;

    it('ignores a single harsh or a single friendly voter among four', () => {
        expect(after([-35, 0, 0, 0])).toBeCloseTo(0, 5);
        expect(after([35, 0, 0, 0])).toBeCloseTo(0, 5);
    });

    it('lets two friends of four move it only halfway (a split vote counts as the middle)', () => {
        // (a smaller move than the per-match limit, which would hide the difference)
        expect(after([20, 20, 0, 0])).toBeCloseTo(after([20, 20, 20, 20]) / 2, 1);
        expect(after([20, 20, 0, 0])).toBeGreaterThan(0);
    });
});

describe('F9 a match with fewer than three votes moves nothing', () => {
    it('keeps the counts but makes no change and no match rating', () => {
        const skills = all(60);
        const s = summarize(skills, [35, 35]);
        expect(s.votes).toBe(2);
        expect(s.score).toBeNull();
        expect(R.applySummary(skills, s)).toEqual(skills);
    });
});

describe('F5 a self-rating can only pull a start 10 points from average', () => {
    it('starts a 99 and a 1 within 10 of 60', () => {
        expect(R.startSkills(all(99)).pace).toBe(70);
        expect(R.startSkills(all(1)).pace).toBe(50);
        expect(R.startSkills(all(70)).pace).toBe(65);   // small claims still pull halfway
        expect(R.startSkills(all(99)).goalkeeping).toBe(R.GK_START);
    });
});

describe('F6 playing several matches a week does not drift a rating upwards', () => {
    it('keeps the average at 60 for 1, 2 and 3 matches a week when nothing really changes', () => {
        for (const perWeek of [1, 2, 3]) {
            const finals = [];
            for (let seed = 1; seed <= 600; seed++) {
                const next = rng(seed * 7919);
                const events = Array.from({ length: 40 }, (_, i) => ({ week: Math.floor(i / perWeek), effects: { total: (next() - 0.5) * 8 } }));
                finals.push(R.replayOverall(60, events).overall);
            }
            expect(Math.abs(mean(finals) - 60)).toBeLessThan(1.5);
        }
    });

    it('never rises more than a week allows, however many matches are played', () => {
        const events = rep(4, { week: 'w', effects: { total: 3 } });
        expect(R.replayOverall(60, events).overall).toBe(60 + R.MAX_RISE_PER_WEEK);
    });
});

describe('F7 the rating catches up with what the skills say', () => {
    const play = (perWeek) => {
        let skills = R.startSkills(all(99));
        const start = R.computeRatings({ skills }).overall;
        const events = [];
        const moves = [...rep(6, -30), ...rep(30, 0)];
        moves.forEach((move, i) => {
            const before = skills;
            skills = R.applySummary(skills, R.summarizeVotes(skills, rep(4, 0).map((_, j) => vote(skills, move, 'r' + j)), { v3: true }));
            events.push({
                week: Math.floor(i / perWeek),
                effects: R.matchEffect({ matchesAfter: i + 1, skillsBefore: before, skillsAfter: skills }),
                target: R.targetOverall({ skills, matches: i + 1 })
            });
        });
        return { overall: R.replayOverall(start, events).overall, target: R.targetOverall({ skills, matches: moves.length }) };
    };

    it('ends within a few points of the skills, one match a week or three', () => {
        for (const perWeek of [1, 3]) {
            const { overall, target } = play(perWeek);
            expect(Math.abs(overall - target)).toBeLessThanOrEqual(R.CATCH_UP_GAP + 1);
        }
    });

    it('does nothing when the rating is already close to its skills', () => {
        const lines = R.replayOverall(60, [{ week: 'w', effects: { total: 1 }, target: 62 }]).lines;
        expect(lines[0].effects.catchUp).toBe(0);
    });
});

describe('F10 every match sums to zero Elo', () => {
    it('with teams of different sizes', () => {
        const d = R.eloDeltas({ teamA: ['a', 'b', 'c', 'd', 'e'], teamB: ['f', 'g', 'h', 'i'], scoreA: 3, scoreB: 1, eloOf: () => 1000, matchesOf: () => 20 });
        expect([...d.values()].reduce((t, x) => t + x, 0)).toBeCloseTo(0, 9);
    });

    it('with new and experienced players (different K)', () => {
        const d = R.eloDeltas({ teamA: ['a', 'b', 'c'], teamB: ['d', 'e', 'f'], scoreA: 5, scoreB: 0, eloOf: () => 1000, matchesOf: id => (id < 'd' ? 30 : 2) });
        expect([...d.values()].reduce((t, x) => t + x, 0)).toBeCloseTo(0, 9);
    });

    it('is unchanged for equal teams of equal experience', () => {
        const d = R.eloDeltas({ teamA: ['a', 'b'], teamB: ['c', 'd'], scoreA: 2, scoreB: 0, eloOf: () => 1000, matchesOf: () => 30 });
        expect(d.get('a')).toBeCloseTo(20 * 1.5 * 0.5, 9);
    });
});

describe('Rules 4: a match rating means the same at every level, and an award needs someone who stood out', () => {
    const summarize4 = (skills, moves) => R.summarizeVotes(skills, moves.map((m, i) => vote(skills, m, 'r' + i)), { v4: true });

    it('scores a strong and an average player pushed to the top the same', () => {
        expect(summarize4(all(90), rep(4, 99)).score).toBe(R.ANSWER.average + R.SCORE_UP);
        expect(summarize4(all(60), rep(4, 99)).score).toBe(R.ANSWER.average + R.SCORE_UP);
    });

    it('never reads below 4.5, and an untouched night is 6.5', () => {
        expect(summarize4(all(45), rep(4, -99)).score).toBe(R.ANSWER.average - R.SCORE_DOWN);
        expect(summarize4(all(90), rep(4, 0)).score).toBe(R.ANSWER.average);
    });

    it('still moves skills by the full vote', () => {
        const skills = all(60);
        expect(R.applySummary(skills, summarize4(skills, rep(4, 20))).pace)
            .toBe(R.applySummary(skills, summarize(skills, rep(4, 20))).pace);
    });

    it('gives no award when nobody stood out', () => {
        const ratings = matchRatings(['a', 'b', 'c'].map(player => ({ player, ...summarize4(all(60), rep(4, 0)) })));
        expect(podium(ratings, [{ player: 'a', goals: 3 }], { min: AWARD_MIN_SCORE })).toEqual([]);
        const standout = matchRatings([{ player: 'd', ...summarize4(all(60), rep(4, 10)) }, ...ratings]);
        expect(podium(standout, [], { min: AWARD_MIN_SCORE })).toEqual(['d']);
    });

    it('counts most players when a few teammates skip voting: 5 voters each, 3 needed', () => {
        const tasks = R.assignRatings(Array.from({ length: 10 }, (_, i) => 'p' + i), 5);
        const votersOf = (id) => tasks.filter(t => t.ratees.includes(id)).length;
        expect(tasks.every(t => t.ratees.length === 5 && votersOf(t.rater) === 5)).toBe(true);
    });
});
