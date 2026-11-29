import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';

/** Card sharing policy, new-match emails, reply alerts, the reply reminder and the season awards. */
let mongoServer;
let app;
let inviteCode;
const people = {};
const HOUR = 3600 * 1000;
const auth = (key) => ({ Authorization: `Bearer ${people[key].token}` });
const SELF = { pace: 70, attack: 70, passing: 70, defence: 70, physical: 70, goalkeeping: 40 };

const signUp = async (key, extra = {}) => {
    const res = await request(app).post('/api/auth/register').send({
        email: `${key}@test.dev`, password: 'secret123', name: key, phone: '+20 100 000 0000', position: 'MID',
        selfRating: SELF, consent: true, inviteCode, ...extra
    });
    expect(res.status).toBe(201);
    people[key] = { token: res.body.accessToken, playerId: res.body.player._id };
};

const newMatch = async (place, hoursAhead = 48) => {
    const res = await request(app).post('/api/matches').set(auth('boss'))
        .send({ place, kickoff: new Date(Date.now() + hoursAhead * HOUR).toISOString() });
    expect(res.status).toBe(201);
    return res.body;
};

const reply = (key, id, status) => request(app).post(`/api/matches/${id}/rsvp`).set(auth(key)).send({ status });

beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    process.env.MONGO_URI = mongoServer.getUri();
    process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1';
    process.env.REFRESH_TOKEN_SECRET = 'test-refresh-test-refresh-test-refresh-1';
    process.env.ORGANIZER_EMAIL = 'boss@test.dev';
    process.env.ORGANIZER_SETUP_CODE = 'setup-code-1234';
    process.env.PORT = '0';
    // Never touch real services from tests (empty values aren't overwritten by .env).
    for (const k of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET', 'GMAIL_USER', 'GMAIL_APP_PASSWORD', 'BREVO_API_KEY', 'EMAIL_FROM', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'GOOGLE_CLIENT_ID']) process.env[k] = '';
    app = (await import('../server.js')).default;
    await mongoose.connection.asPromise();
    await signUp('boss', { inviteCode: undefined, setupCode: 'setup-code-1234' });
    inviteCode = (await request(app).get('/api/organizer/invite').set(auth('boss'))).body.inviteCode;
    for (const key of ['omar', 'seif', 'ali']) await signUp(key);
}, 120000);

afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer?.stop();
});

describe('Sharing cards with player photos', () => {
    it('lets the app download every photo it can show, so cards can be turned into pictures', async () => {
        const csp = (await request(app).get('/health')).headers['content-security-policy'];
        const sources = (name) => csp.split(';').map(s => s.trim()).find(s => s.startsWith(`${name} `)).split(' ').slice(1);
        const photoHosts = sources('img-src').filter(s => s.startsWith('https://'));
        expect(photoHosts.length).toBeGreaterThan(1);
        for (const host of photoHosts) expect(sources('connect-src')).toContain(host);
    });
});

describe('New match', () => {
    it('emails every other member as well as notifying their phones', async () => {
        const sent = [];
        const realFetch = global.fetch;
        process.env.BREVO_API_KEY = 'test-key';
        process.env.EMAIL_FROM = 'club@test.dev';
        global.fetch = async (url, options) => {
            sent.push({ url: String(url), body: JSON.parse(options.body) });
            return { ok: true, text: async () => '' };
        };
        try {
            await newMatch('Email Arena');
            for (let i = 0; i < 50 && sent.length < 3; i++) await new Promise(r => setTimeout(r, 100));
        } finally {
            global.fetch = realFetch;
            process.env.BREVO_API_KEY = '';
            process.env.EMAIL_FROM = '';
        }
        expect(sent.map(s => s.body.to[0].email).sort()).toEqual(['ali@test.dev', 'omar@test.dev', 'seif@test.dev']);
        expect(sent[0].body.subject).toBe('New match ⚽');
    });
});

describe('Reply alerts for the organizer', () => {
    it('groups replies: one alert at once, the rest together after 15 minutes', async () => {
        const { sendReplyAlert, ALERT_GAP_MS } = await import('../services/activityService.js');
        const { default: Match } = await import('../models/Match.js');
        const match = await newMatch('Alert Park');
        // Hold the automatic alert back so the test controls the timing.
        await Match.updateOne({ _id: match._id }, { $set: { replyAlertAt: new Date() } });
        await reply('omar', match._id, 'in');
        await reply('seif', match._id, 'out');
        expect(await sendReplyAlert(match._id)).toBeNull(); // too soon after the last alert
        const later = new Date(Date.now() + ALERT_GAP_MS + 1000);
        const alert = await sendReplyAlert(match._id, later);
        expect(alert.title).toBe('⚽ 1/10 in · Alert Park');
        expect(alert.body).toBe("In: omar · Can't make it: seif");
        expect(await sendReplyAlert(match._id, new Date(+later + ALERT_GAP_MS + 1000))).toBeNull(); // nothing new
    });

    it('ignores the organizer\'s own reply and replies the organizer entered for someone', async () => {
        const { sendReplyAlert } = await import('../services/activityService.js');
        const match = await newMatch('Quiet Park');
        await reply('boss', match._id, 'in');
        await request(app).post(`/api/matches/${match._id}/roster`).set(auth('boss')).send({ playerId: people.ali.playerId, status: 'in' });
        expect(await sendReplyAlert(match._id, new Date(Date.now() + HOUR))).toBeNull();
    });

    it('lists the players\' own replies on the organizer page, newest first', async () => {
        const match = await newMatch('List Park');
        await reply('omar', match._id, 'maybe');
        await reply('seif', match._id, 'in');
        const { body } = await request(app).get('/api/organizer/overview').set(auth('boss'));
        const mine = body.replies.filter(r => r.matchId === match._id);
        expect(mine.map(r => [r.playerId, r.status])).toEqual([[people.seif.playerId, 'in'], [people.omar.playerId, 'maybe']]);
        expect(mine[0]).toMatchObject({ place: 'List Park' });
        expect((await request(app).get('/api/organizer/overview').set(auth('omar'))).status).toBe(403);
    });
});

describe('Remind players who have not answered', () => {
    it('reaches only those with no reply at all (not the maybes)', async () => {
        const match = await newMatch('Nudge Park');
        await reply('omar', match._id, 'maybe');
        const res = await request(app).post(`/api/matches/${match._id}/notify`).set(auth('boss')).send({ kind: 'remind' });
        expect(res.status).toBe(200);
        expect(res.body.recipients).toBe(2); // seif and ali
        expect((await request(app).post(`/api/matches/${match._id}/notify`).set(auth('boss')).send({ kind: 'remind' })).status).toBe(429);
    });
});

describe('Season awards table', () => {
    it('ranks scorers, Player of the Match wins and attendance for the chosen period', async () => {
        const { default: Match } = await import('../models/Match.js');
        const p = (k) => people[k].playerId;
        const base = { createdBy: new mongoose.Types.ObjectId(), place: 'Past', status: 'completed', ratingsFinalized: true, score: { a: 3, b: 1 } };
        await Match.create({ ...base, kickoff: new Date(Date.now() - HOUR), teamA: [p('omar'), p('seif')], teamB: [p('ali')], stats: [{ player: p('omar'), goals: 2 }, { player: p('ali'), goals: 1 }], mvp: p('omar') });
        await Match.create({ ...base, kickoff: new Date(Date.now() - 2 * HOUR), teamA: [p('omar')], teamB: [p('ali')], stats: [{ player: p('ali'), goals: 3 }], mvp: p('ali'), attendance: [{ player: p('omar'), state: 'no_show' }] });
        await Match.create({ ...base, kickoff: new Date('2020-01-01T18:00:00Z'), teamA: [p('seif')], teamB: [p('ali')], stats: [{ player: p('seif'), goals: 9 }], mvp: p('seif') });

        const { body, status } = await request(app).get('/api/leaders?period=season').set(auth('omar'));
        expect(status).toBe(200);
        expect(body.totalMatches).toBe(2);
        expect(body.scorers.map(r => [r.playerId, r.value])).toEqual([[p('ali'), 4], [p('omar'), 2]]);
        expect(body.mvps.map(r => r.value)).toEqual([1, 1]);
        expect(body.attendance[0]).toMatchObject({ playerId: p('ali'), value: 2 });
        expect(body.attendance.find(r => r.playerId === p('omar')).value).toBe(1); // the no-show doesn't count
        expect(body.players[p('ali')].name).toBe('ali');

        const all = (await request(app).get('/api/leaders?period=all').set(auth('omar'))).body;
        expect(all.totalMatches).toBe(3);
        expect(all.scorers[0]).toMatchObject({ playerId: p('seif'), value: 9 });
        expect((await request(app).get('/api/leaders?period=forever').set(auth('omar'))).status).toBe(400);
        expect((await request(app).get('/api/leaders')).status).toBe(401);
    });
});
