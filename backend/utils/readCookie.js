import { parse } from 'cookie';

/**
 * One cookie from a request, read directly from its Cookie header. Used by the only two calls that
 * run on the sign-in cookie (refresh and logout). There is deliberately no cookie middleware on the
 * app: nothing else reads cookies, and those two calls are guarded by middlewares/sameSiteOnly.js.
 */
export const readCookie = (req, name) => {
    const header = req.headers?.cookie;
    if (typeof header !== 'string' || !header) return undefined;
    try { return parse(header)[name]; } catch { return undefined; }
};
