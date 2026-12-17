import { describe, it, expect } from '@jest/globals';
import { MESSAGES, EMAIL, localize, formatWhen } from '../services/messages.js';

const kickoff = new Date('2026-12-19T18:00:00Z');
const vars = {
    place: 'Pitch 4', kickoff, confirmed: 7, capacity: 10, note: 'Bring a white shirt', mapUrl: 'https://maps.example/x',
    teamA: 'omar, seif', teamB: 'ali, boss', from: 61, to: 64,
    groups: [{ list: 'confirmed', names: ['omar', 'seif'] }, { list: 'out', names: ['ali'] }],
    change: { who: 'omar', from: 'confirmed', to: 'out' }, promoted: ['ali'], checkTeams: true
};

describe('server messages in English and Arabic', () => {
    it('has every message in both languages', () => {
        expect(Object.keys(MESSAGES.ar).sort()).toEqual(Object.keys(MESSAGES.en).sort());
        expect(Object.keys(EMAIL.ar).sort()).toEqual(Object.keys(EMAIL.en).sort());
    });

    it.each(Object.keys(MESSAGES.en))('writes %s fully in each language', (key) => {
        for (const lang of ['en', 'ar']) {
            const m = localize({ key, vars, url: '/x' }, lang);
            expect(m.title).toBeTruthy();
            expect(`${m.title} ${m.body}`).not.toMatch(/undefined|NaN|null|\[object/);
            expect(m.url).toBe('/x');
        }
    });

    it('writes Arabic for Arabic players and English for everyone else', () => {
        expect(localize({ key: 'teamsOut', vars }, 'ar').title).toBe('الفرق نزلت 👕');
        expect(localize({ key: 'teamsOut', vars }, 'en').title).toBe('Teams are out 👕');
        expect(localize({ key: 'teamsOut', vars }, undefined).title).toBe('Teams are out 👕');
        expect(localize({ key: 'cancelled', vars }, 'ar').body).toContain(formatWhen(kickoff, 'ar'));
    });

    it('keeps the English texts the organizer alerts had', () => {
        expect(localize({ key: 'replyAlert', vars }, 'en')).toMatchObject({ title: '⚽ 7/10 in · Pitch 4', body: "In: omar, seif · Can't make it: ali" });
        expect(localize({ key: 'changeAlert', vars }, 'en').body).toBe("omar: In → Can't make it · Moved up from the waitlist: ali · Check the teams");
    });

    it('sends an already-written message as it is', () => {
        const m = { title: 'New pitch', body: 'From the organizer', url: '/' };
        expect(localize(m, 'ar')).toBe(m);
    });
});
