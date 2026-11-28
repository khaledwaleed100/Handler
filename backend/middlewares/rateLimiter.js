import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import jwt from 'jsonwebtoken';

const json = (message) => ({ message });
const base = { standardHeaders: 'draft-7', legacyHeaders: false };

/** The signed-in person (valid token only), otherwise the network address. */
const personKey = (req) => {
    const header = req.headers.authorization || '';
    if (header.startsWith('Bearer ')) {
        try {
            const { id } = jwt.verify(header.slice(7), process.env.JWT_SECRET, { algorithms: ['HS256'] });
            if (id) return `user:${id}`;
        } catch { /* expired or forged: count it against the network */ }
    }
    return ipKeyGenerator(req.ip);
};

// General API budget. Counted per person: live updates make every open app reload when something
// changes, and friends on the same Wi-Fi share one network address.
export const apiLimiter = rateLimit({
    ...base,
    windowMs: 15 * 60 * 1000,
    limit: 900,
    keyGenerator: personKey,
    message: json('Too many requests, please slow down.'),
    skip: (req) => req.path.startsWith('/polls')
});

// Polls are refreshed live while the vote screen is open.
export const pollLimiter = rateLimit({
    ...base,
    windowMs: 60 * 1000,
    limit: 120,
    keyGenerator: personKey,
    message: json('Too many poll requests, slow down for a moment.')
});

// Login / sign-up: keyed per IP + email, so one person guessing passwords
// gets blocked without locking out everyone else on the same Wi-Fi.
export const authLimiter = rateLimit({
    ...base,
    windowMs: 15 * 60 * 1000,
    limit: 10,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${String(req.body?.email || '').toLowerCase()}`,
    message: json('Too many attempts. Try again in 15 minutes.')
});

// Password reset codes and invite-code checks: strict, to stop guessing.
export const strictLimiter = rateLimit({
    ...base,
    windowMs: 60 * 60 * 1000,
    limit: 10,
    message: json('Too many attempts. Try again later.')
});
