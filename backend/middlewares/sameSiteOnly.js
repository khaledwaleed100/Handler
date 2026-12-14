import { httpError } from '../utils/httpError.js';

/** The header our own app adds to every API call. A page on another website can't add it. */
export const APP_HEADER = 'x-requested-with';
export const APP_HEADER_VALUE = 'handler';

const hostOf = (value) => {
    try { return new URL(value).host; } catch { return ''; }
};

/**
 * Protection against cross-site request forgery for the few calls that run on a cookie (sign-in
 * refresh and sign-out). Every other call carries its token in a header, which a forged request
 * can't set. A request is accepted only when all of this holds:
 *   - the browser says it comes from our own site (Sec-Fetch-Site, when it sends one),
 *   - an Origin header, when present, is this site (or FRONTEND_URL),
 *   - it carries the app's own header, which a plain form, link or image can't add and a script on
 *     another website can't add either (CORS only allows our site).
 */
export const sameSiteOnly = (req, res, next) => {
    const fetchSite = req.get('sec-fetch-site');
    if (fetchSite && !['same-origin', 'same-site', 'none'].includes(fetchSite)) return next(httpError(403, 'Not allowed from another site'));

    const origin = req.get('origin');
    if (origin) {
        const allowed = new Set([req.get('host'), hostOf(process.env.FRONTEND_URL || '')].filter(Boolean));
        if (!allowed.has(hostOf(origin))) return next(httpError(403, 'Not allowed from another site'));
    }

    if (req.get(APP_HEADER) !== APP_HEADER_VALUE) return next(httpError(403, 'Not allowed from another site'));
    next();
};
