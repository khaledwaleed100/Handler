import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';

/** Ratings and voting are one switch: off means no ratings anywhere and no votes to give, at most 3 changes a month. */
let mongoServer, app, inviteCode, Match, Player, User;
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
    ({ default: Player } = await import('../models/Player.js'));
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
        // Seif sees nobody's, not even their own, and nobody sees Seif's.
        expect((await card('seif', 'omar')).overall).toBeUndefined();
        expect((await card('omar', 'seif')).overall).toBeUndefined();
        expect((await card('omar', 'seif')).attrs).toBeUndefined();
        expect((await card('omar', 'ali')).overall).toEqual(expect.any(Number));
        const own = (await me('seif')).player;
        expect(own.overall).toBeUndefined();
        expect(own.attrs).toBeUndefined();
        expect(own.medals.some(m => m.key === 'rated7')).toBe(false);
        expect((await me('omar')).player.medals.some(m => m.key === 'rated7')).toBe(true);
        expect((await request(app).get('/api/me/progress').set(auth('seif'))).body.trend).toEqual([]);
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

    it('hides them from the organizer too when they turn it off, except on the Organizer pages', async () => {
        await set('boss', false);
        expect((await card('boss', 'omar')).overall).toBeUndefined();
        const { members } = (await request(app).get('/api/organizer/overview?part=players').set(auth('boss'))).body;
        for (const m of members) expect(m.overall).toEqual(expect.any(Number));
        await set('boss', true);
    });

    it('needs a yes or no', async () => {
        expect((await request(app).put('/api/me/ratings-visibility').set(auth('omar')).send({ show: 'maybe' })).status).toBe(400);
    });
});

describe('voting', () => {
    const open = async () => {
        const boss = await User.findOne({ email: 'boss@test.dev' });
        return Match.create({ createdBy: boss._id, place: 'Vote pitch', kickoff: new Date(Date.now() - 7200000), status: 'upcoming', teamA: [id('omar'), id('seif')], teamB: [id('ali'), id('boss')] });
    };
    const result = (m) => request(app).post(`/api/matches/${m._id}/result`).set(auth('boss')).send({ score: { a: 2, b: 1 } });
    const raters = async (m) => (await Match.findById(m._id)).ratingAssignments.map(a => String(a.rater));
    const setRaw = (key, hidden) => Player.updateOne({ _id: id(key) }, { $set: { ratingsHidden: hidden } });

    it('never asks someone who turned it off, but the others still rate them', async () => {
        await setRaw('seif', true);
        const m = await open();
        expect((await result(m)).status).toBe(200);
        expect((await raters(m)).sort()).toEqual([id('omar'), id('ali'), id('boss')].sort());
        const { ratingAssignments } = await Match.findById(m._id);
        expect(ratingAssignments.flatMap(a => a.ratees.map(String)).filter(x => x === id('seif'))).toHaveLength(3);

        const seen = (await request(app).get(`/api/matches/${m._id}`).set(auth('seif'))).body;
        expect(seen.ratings).toBeNull();
        expect(seen.playerRatings).toEqual([]);
        expect((await request(app).get('/api/home').set(auth('seif'))).body.todo.rate).toEqual([]);
        expect((await request(app).get(`/api/matches/${m._id}/rating-task`).set(auth('seif'))).status).toBe(403);
        // Kudos have nothing to do with ratings: still open.
        const kudos = [{ to: id('omar'), sticker: 'spirit' }];
        expect((await request(app).put(`/api/matches/${m._id}/kudos`).set(auth('seif')).send({ kudos })).status).toBe(200);
        await setRaw('seif', false);
    });

    it('drops the votes still owed when it is turned off, and closes a round that waited only for them', async () => {
        const m = await open();
        await result(m);
        await User.updateMany({}, { $set: { 'ratingToggles.month': '2000-01' } });
        await Match.updateOne({ _id: m._id }, { $set: { 'ratingAssignments.$[a].done': true } }, { arrayFilters: [{ 'a.rater': { $ne: new mongoose.Types.ObjectId(id('ali')) } }] });
        expect((await set('ali', false)).status).toBe(200);
        expect(await raters(m)).not.toContain(id('ali'));
        expect((await Match.findById(m._id)).ratingsFinalized).toBe(true);
        await setRaw('ali', false);
    });

    it('names the Player of the Match, but not who came second and third', async () => {
        const m = await open();
        await Match.updateOne({ _id: m._id }, { $set: { status: 'completed', ratingsFinalized: true, mvp: id('omar'), mvpTop: [id('omar'), id('ali'), id('boss')] } });
        const top = async (key) => (await request(app).get(`/api/matches/${m._id}`).set(auth(key))).body.mvpTop.map(t => t.player);
        expect(await top('seif')).toEqual([id('omar'), id('ali'), id('boss')]);
        await setRaw('seif', true);
        expect(await top('seif')).toEqual([id('omar')]);
        await setRaw('seif', false);
    });

    it('has no round at all when everyone turned it off', async () => {
        await Player.updateMany({}, { $set: { ratingsHidden: true } });
        const m = await open();
        expect((await result(m)).status).toBe(200);
        expect(await raters(m)).toEqual([]);
        expect((await Match.findById(m._id)).ratingsFinalized).toBe(true);
        await Player.updateMany({}, { $set: { ratingsHidden: false } });
    });
});
