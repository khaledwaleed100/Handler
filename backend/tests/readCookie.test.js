import { describe, it, expect } from '@jest/globals';
import { readCookie } from '../utils/readCookie.js';

const req = (cookie) => ({ headers: cookie === undefined ? {} : { cookie } });

describe('Reading the sign-in cookie', () => {
    it('finds the cookie among others', () => {
        expect(readCookie(req('a=1; refreshToken=abc.def.ghi; theme=dark'), 'refreshToken')).toBe('abc.def.ghi');
    });
    it('gives nothing when it is missing or there are no cookies', () => {
        expect(readCookie(req('a=1'), 'refreshToken')).toBeUndefined();
        expect(readCookie(req(''), 'refreshToken')).toBeUndefined();
        expect(readCookie(req(undefined), 'refreshToken')).toBeUndefined();
        expect(readCookie({}, 'refreshToken')).toBeUndefined();
    });
    it('decodes the value and never throws on junk', () => {
        expect(readCookie(req('refreshToken=a%20b'), 'refreshToken')).toBe('a b');
        expect(() => readCookie(req(';;;=== %%%'), 'refreshToken')).not.toThrow();
    });
});
