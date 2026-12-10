import { describe, it, expect } from '@jest/globals';
import { styleOf } from '../services/ratingService.js';

const flat = (n) => ({ pace: n, attack: n, passing: n, defence: n, physical: n, goalkeeping: 50 });
/** Four teammates have rated them: enough for a blended crest. */
const rated = { raterCount: 4 };

describe('Crests from the whole profile', () => {
    it('keeps the single animal when one skill clearly leads', () => {
        expect(styleOf({ ...flat(60), pace: 80 }, 'MID', rated)).toBe('rocket');
        expect(styleOf({ ...flat(60), defence: 78 }, 'FWD', rated)).toBe('wall');
    });

    it('gives a blended animal when two skills stand out together', () => {
        expect(styleOf({ ...flat(58), pace: 78, attack: 76 }, 'MID', rated)).toBe('falcon');
        expect(styleOf({ ...flat(58), attack: 78, passing: 75 }, 'DEF', rated)).toBe('wolf');
        expect(styleOf({ ...flat(58), attack: 78, physical: 77 }, 'DEF', rated)).toBe('shark');
        expect(styleOf({ ...flat(58), passing: 78, defence: 77 }, 'FWD', rated)).toBe('owl');
        expect(styleOf({ ...flat(58), defence: 78, physical: 76 }, 'FWD', rated)).toBe('bear');
        expect(styleOf({ ...flat(58), pace: 78, passing: 76 }, 'FWD', rated)).toBe('panther');
        expect(styleOf({ ...flat(58), pace: 78, defence: 76 }, 'FWD', rated)).toBe('greyhound');
        expect(styleOf({ ...flat(58), pace: 78, physical: 76 }, 'FWD', rated)).toBe('buffalo');
        expect(styleOf({ ...flat(58), attack: 78, defence: 76 }, 'MID', rated)).toBe('tiger');
        expect(styleOf({ ...flat(58), passing: 78, physical: 76 }, 'FWD', rated)).toBe('orca');
        // The order the two skills are written in makes no difference.
        expect(styleOf({ ...flat(58), attack: 76, pace: 78 }, 'MID', rated)).toBe('falcon');
    });

    it('needs the pair to stand out: a flat profile keeps the single animal', () => {
        expect(styleOf({ ...flat(60), pace: 62, attack: 61, passing: 61 }, 'FWD', rated)).toBe('rocket'); // three close: no clear pair
        expect(styleOf({ ...flat(60), pace: 70, attack: 62 }, 'MID', rated)).toBe('rocket'); // second is too far behind
    });

    it('makes a player who is strong at everything the Lion, but not someone who is merely average', () => {
        expect(styleOf(flat(72), 'MID', rated)).toBe('lion');
        expect(styleOf({ ...flat(70), pace: 74 }, 'DEF', rated)).toBe('lion'); // within 6 of each other
        expect(styleOf(flat(60), 'MID', rated)).toBe('playmaker'); // everyone starts near 60: not a Lion yet
        expect(styleOf(flat(66), 'FWD', rated)).toBe('lion');
        expect(styleOf(flat(65), 'FWD', rated)).toBe('finisher');
    });

    it('keeps the single animal until four teammates have rated the player', () => {
        expect(styleOf({ ...flat(58), pace: 78, attack: 76 }, 'MID')).toBe('rocket');
        expect(styleOf({ ...flat(58), pace: 78, attack: 76 }, 'MID', { raterCount: 3 })).toBe('rocket');
        expect(styleOf(flat(72), 'MID')).toBe('playmaker'); // everyone starts level: not a Lion yet
        expect(styleOf({ ...flat(58), pace: 78, attack: 76 }, 'MID', rated)).toBe('falcon');
    });

    it('leaves the Keeper rules alone', () => {
        expect(styleOf({ ...flat(72) }, 'GK')).toBe('keeper'); // not yet rated in goal by enough people
        expect(styleOf({ ...flat(60), goalkeeping: 90 }, 'FWD', rated)).toBe('keeper');
    });
});

describe('Every pair of skills has its own animal', () => {
    it('gives each of the ten pairs a different crest', () => {
        const skills = ['pace', 'attack', 'passing', 'defence', 'physical'];
        const seen = new Map();
        for (let i = 0; i < skills.length; i++) {
            for (let j = i + 1; j < skills.length; j++) {
                const attrs = { ...flat(58), [skills[i]]: 78, [skills[j]]: 76 };
                const style = styleOf(attrs, 'MID', { raterCount: 4 });
                expect(seen.has(style)).toBe(false); // nobody shares
                seen.set(style, `${skills[i]}+${skills[j]}`);
            }
        }
        expect(seen.size).toBe(10);
    });
});
