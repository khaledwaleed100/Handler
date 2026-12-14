import { describe, it, expect, afterEach } from '@jest/globals';
import { sameSiteOnly } from '../middlewares/sameSiteOnly.js';

/** Runs the check on a made-up request and says whether it let it through, or why not. */
const run = (headers) => {
    const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
    const req = { get: (name) => lower[name.toLowerCase()] };
    let result = 'blocked without an error';
    sameSiteOnly(req, {}, (err) => { result = err ? err.status : 'allowed'; });
    return result;
};
const APP = { 'X-Requested-With': 'handler', Host: 'handler.example' };

describe('The cookie routes only accept our own site', () => {
    afterEach(() => { delete process.env.FRONTEND_URL; });

    it('lets our own app through, with or without the browser\'s extra hints', () => {
        expect(run(APP)).toBe('allowed');
        expect(run({ ...APP, Origin: 'https://handler.example', 'Sec-Fetch-Site': 'same-origin' })).toBe('allowed');
        expect(run({ ...APP, 'Sec-Fetch-Site': 'same-site' })).toBe('allowed');
        expect(run({ ...APP, 'Sec-Fetch-Site': 'none' })).toBe('allowed');
    });

    it('refuses a request without the app\'s header (a form, a link, an image)', () => {
        expect(run({ Host: 'handler.example' })).toBe(403);
        expect(run({ Host: 'handler.example', 'X-Requested-With': 'XMLHttpRequest' })).toBe(403);
        expect(run({ Host: 'handler.example', Origin: 'https://handler.example' })).toBe(403);
    });

    it('refuses another website, even with the header', () => {
        expect(run({ ...APP, Origin: 'https://evil.example' })).toBe(403);
        expect(run({ ...APP, Origin: 'https://handler.example.evil.example' })).toBe(403);
        expect(run({ ...APP, Origin: 'null' })).toBe(403);
        expect(run({ ...APP, 'Sec-Fetch-Site': 'cross-site' })).toBe(403);
    });

    it('accepts the separately hosted app when FRONTEND_URL names it', () => {
        process.env.FRONTEND_URL = 'https://app.example.com';
        expect(run({ ...APP, Origin: 'https://app.example.com' })).toBe('allowed');
        expect(run({ ...APP, Origin: 'https://other.example.com' })).toBe(403);
    });
});
