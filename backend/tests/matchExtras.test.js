import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';

/** Kudos stickers, the form chart, the payment tick and saved pitches. */
let mongoServer, app, inviteCode, Match, User, match;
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
const view = async (key) => (await request(app).get(`/api/matches/${match._id}`).set(auth(key))).body;
const kudos = (key, list, m = match) => request(app).put(`/api/matches/${m._id}/kudos`).set(auth(key)).send({ kudos: list });
const medals = async (key) => (await request(app).get('/api/me').set(auth(key))).body.player.medals;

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
    for (const key of ['omar', 'seif', 'ali', 'hana']) await signUp(key);
    const boss = await User.findOne({ email: 'boss@test.dev' });
    match = await Match.create({
        createdBy: boss._id, place: 'Old Pitch', kickoff: new Date(Date.now() - 86400000), status: 'completed',
        teamA: [id('omar'), id('seif')], teamB: [id('ali'), id('boss')], score: { a: 1, b: 0 }, ratingsFinalized: true,
        playerRatings: [{ player: id('seif'), score: 73 }]
    });
}, 120000);

afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer?.stop();
});

describe('kudos', () => {
    it('lets a player give one of each of the four stickers, never to themselves', async () => {
        expect((await kudos('omar', [{ to: id('seif'), sticker: 'spirit' }, { to: id('ali'), sticker: 'pass' }])).status).toBe(200);
        expect((await kudos('omar', [{ to: id('omar'), sticker: 'spirit' }])).status).toBe(400);
        expect((await kudos('omar', [{ to: id('seif'), sticker: 'rubbish' }])).status).toBe(400);
        expect((await kudos('omar', [{ to: id('seif'), sticker: 'spirit' }, { to: id('ali'), sticker: 'spirit' }])).status).toBe(400); // the same sticker twice
        expect((await kudos('omar', [{ to: id('seif'), sticker: 'spirit' }, { to: id('seif'), sticker: 'pass' }])).status).toBe(400); // one player, two stickers
        expect((await kudos('hana', [{ to: id('seif'), sticker: 'spirit' }])).status).toBe(403); // didn't play
    });

    it('shows what each player received, never who gave it', async () => {
        await kudos('ali', [{ to: id('seif'), sticker: 'spirit' }]);
        const body = await view('seif');
        expect(body.kudos).toContainEqual({ player: id('seif'), sticker: 'spirit', n: 2 });
        expect(JSON.stringify(body.kudos)).not.toMatch(/from/);
        expect(body.myKudos).toEqual([]);
        expect((await view('omar')).myKudos).toHaveLength(2);
    });

    it('replaces my earlier choice and counts towards the medal', async () => {
        await kudos('omar', [{ to: id('seif'), sticker: 'worker' }]);
        expect((await view('omar')).myKudos).toEqual([{ to: id('seif'), sticker: 'worker' }]);
        expect((await medals('seif')).find(m => m.key === 'kudos').n).toBe(2);
    });

    it('closes a week after the match', async () => {
        const old = await Match.create({ createdBy: (await User.findOne())._id, place: 'P', kickoff: new Date(Date.now() - 9 * 86400000), status: 'completed', teamA: [id('omar')], teamB: [id('seif')] });
        expect((await kudos('omar', [{ to: id('seif'), sticker: 'spirit' }], old)).status).toBe(400);
    });
});

describe('form chart', () => {
    it('gives a player\'s recent match ratings, only to those who may see them', async () => {
        const mine = (await request(app).get(`/api/players/${id('seif')}`).set(auth('omar'))).body;
        expect(mine.trend).toEqual([{ matchId: String(match._id), kickoff: expect.any(String), score: 73 }]);
        await request(app).put('/api/me/ratings-visibility').set(auth('seif')).send({ show: false });
        const hidden = (await request(app).get(`/api/players/${id('seif')}`).set(auth('omar'))).body;
        expect(hidden.trend).toEqual([]);
    });
});

describe('paid ticks', () => {
    const pay = (key, playerId, paid) => request(app).put(`/api/matches/${match._id}/paid`).set(auth(key)).send({ playerId, paid });

    it('are set by the organizer, and each player sees only their own', async () => {
        expect((await pay('omar', id('omar'), true)).status).toBe(403);
        const res = await pay('boss', id('omar'), true);
        expect(res.status).toBe(200);
        expect(res.body.paid).toEqual([id('omar')]);
        expect((await view('omar')).myPaid).toBe(true);
        expect((await view('omar')).paid).toBeUndefined();
        expect((await view('seif')).myPaid).toBe(false);
        expect((await medals('omar')).find(m => m.key === 'paid').n).toBe(1);
        expect((await pay('boss', id('omar'), false)).body.paid).toEqual([]);
    });
});

describe('saved pitches', () => {
    it('remembers each place with its map link, once', async () => {
        const create = (place, mapUrl) => request(app).post('/api/matches').set(auth('boss')).send({ place, mapUrl, kickoff: new Date(Date.now() + 86400000).toISOString() });
        expect((await create('City Arena', 'https://www.google.com/maps/search/?api=1&query=30.05,31.23')).status).toBe(201);
        expect((await create('city arena')).status).toBe(201);
        const venues = (await request(app).get('/api/organizer/venues').set(auth('boss'))).body;
        expect(venues.filter(x => x.name.toLowerCase() === 'city arena')).toHaveLength(1);
        expect(venues[0].mapUrl).toContain('30.05,31.23');
        expect((await request(app).get('/api/organizer/venues').set(auth('omar'))).status).toBe(403);
        expect((await request(app).delete(`/api/organizer/venues/${venues[0]._id}`).set(auth('boss'))).status).toBe(200);
    });
});
