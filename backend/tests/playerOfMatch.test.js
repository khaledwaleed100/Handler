import { describe, it, expect } from '@jest/globals';
import { MIN_AWARD_VOTES, matchRatings, podium } from '../services/matchRatings.js';

const s = (player, score, votes = 4) => ({ player, score, votes });

describe('Player of the Match, decided by the ratings', () => {
    it('is the highest average, with goals breaking ties', () => {
        const stats = [{ player: 'b', goals: 2 }, { player: 'c', goals: 0 }];
        expect(podium(matchRatings([s('a', 66), s('b', 80), s('c', 80), s('d', 70)]), stats)).toEqual(['b', 'c', 'd']);
    });

    it('needs at least 3 voters, so one vote can neither win it nor be read off it', () => {
        expect(MIN_AWARD_VOTES).toBe(3);
        const ratings = matchRatings([s('a', 95, 2), s('b', 60, 3), s('c', 90, 1)]);
        expect(ratings).toEqual([{ player: 'b', score: 60 }]);
        expect(podium(ratings, [])).toEqual(['b']);
    });

    it('goes to nobody when too few voted', () => {
        expect(podium(matchRatings([s('a', 95, 2)]), [])).toEqual([]);
    });
});
