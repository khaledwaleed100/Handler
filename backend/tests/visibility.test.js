import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';

/** Everyone sees ratings; turning them off works both ways, at most 3 changes a month. */
let mongoServer, app, inviteCode, Match, User;
const people = {};
const auth = (key) => ({ Authorization: `Bearer ${people[key].token}` });
const all = (n) => ({ pace: n, attack: n, passing: n, defence: n, physical: n, goalkeeping: n });
const id = (key) => people[key].playerId;

const signUp = async (key, extra = {}) => {
    const res = await request(app).post('/api/auth/register').send({
        email: `${key}@test.dev`, password: 'secret123', name: key, phone: '+20 100 000 0000', position: 'MID',
        selfRating: all(70), consent: true, inviteCode, ...extra
    });
    expect(res.status).toBe(201);
    people[key] = { token: res.body.accessToken, playerId: res.body.player._id };
};
const set = (key, show) => request(app).put('/api/me/ratings-visibility').set(auth(key)).send({ show });
const card = async (viewer, of) => (await request(app).get(`/api/players/${id(of)}`).set(auth(viewer))).body.player;
const me = async (key) => (await request(app).get('/api/me').set(auth(key))).body;

beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    process.env.MONGO_URI = mongoServer.getUri();
    process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1';
    process.env.REFRESH_TOKEN_SECRET = 'test-refresh-test-refresh-test-refresh-1';
    process.env.ORGANIZER_EMAIL = 'boss@test.dev';
    process.env.ORGANIZER_SETUP_CODE = 'setup-code-1234';
    process.env.PORT = '0';
    for (const k of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET', 'GMAIL_USER', 'GMAIL_APP_PASSWORD', 'BREVO_API_KEY', 'EMAIL_FROM', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY']) process.env[k] = '';
    app = (await import('../server.js')).default;
    await mongoose.connection.asPromise();
    ({ default: Match } = await import('../models/Match.js'));
    ({ default: User } = await import('../models/User.js'));
    await signUp('boss', { inviteCode: undefined, setupCode: 'setup-code-1234' });
    inviteCode = (await request(app).get('/api/organizer/invite').set(auth('boss'))).body.inviteCode;
    for (const key of ['omar', 'seif', 'ali']) await signUp(key);
    const boss = await User.findOne({ email: 'boss@test.dev' });
    await Match.create({ createdBy: boss._id, place: 'Pitch', kickoff: new Date(Date.now() - 86400000), status: 'completed', teamA: [id('omar'), id('seif')], teamB: [id('ali'), id('boss')], score: { a: 1, b: 0 }, ratingsFinalized: true });
}, 120000);

afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer?.stop();
});

describe('seeing ratings', () => {
    it('is on for everyone to start with', async () => {
        expect(typeof (await card('omar', 'seif')).overall).toBe('number');
        expect((await me('omar')).ratingVisibility).toEqual({ show: true, used: 0, left: 3, locked: false });
    });

    it('works both ways when turned off', async () => {
        const res = await set('seif', false);
        expect(res.status).toBe(200);
        expect(res.body.ratingVisibility).toEqual({ show: false, used: 1, left: 2, locked: false });
        // Seif sees nobody's, nobody sees Seif's, but Seif still sees their own.
        expect((await card('seif', 'omar')).overall).toBeUndefined();
        expect((await card('omar', 'seif')).overall).toBeUndefined();
        expect((await card('omar', 'seif')).attrs).toBeUndefined();
        expect((await card('omar', 'ali')).overall).toEqual(expect.any(Number));
        expect((await me('seif')).player.overall).toEqual(expect.any(Number));
    });

    it('hides them in every list', async () => {
        for (const url of ['/api/players', '/api/matches?scope=past', '/api/leaders?period=all']) {
            const res = await request(app).get(url).set(auth('omar'));
            expect(res.status).toBe(200);
            const players = Array.isArray(res.body) ? res.body : Object.values(res.body.players);
            for (const p of players.filter(x => x._id === id('seif'))) { expect(p.overall).toBeUndefined(); expect(p.attrs).toBeUndefined(); }
        }
    });

    it('never hides anyone from the organizer', async () => {
        expect((await card('boss', 'seif')).overall).toEqual(expect.any(Number));
    });

    it('counts only real changes, and locks after the third this month', async () => {
        expect((await set('seif', false)).body.ratingVisibility.used).toBe(1);
        expect((await set('seif', true)).body.ratingVisibility).toMatchObject({ used: 2, left: 1 });
        expect((await set('seif', false)).body.ratingVisibility).toMatchObject({ used: 3, left: 0, locked: true });
        expect((await set('seif', true)).status).toBe(403);
        expect((await me('seif')).ratingVisibility).toMatchObject({ show: false, locked: true });
    });

    it('opens again next month', async () => {
        await User.updateOne({ email: 'seif@test.dev' }, { $set: { 'ratingToggles.month': '2000-01' } });
        expect((await me('seif')).ratingVisibility).toMatchObject({ used: 0, locked: false });
        expect((await set('seif', true)).status).toBe(200);
    });

    it('needs a yes or no', async () => {
        expect((await request(app).put('/api/me/ratings-visibility').set(auth('omar')).send({ show: 'maybe' })).status).toBe(400);
    });
});
