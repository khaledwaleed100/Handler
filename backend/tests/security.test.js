import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';

/** Sessions end with the password, ratings close on time, and nobody can take another person's notifications. */
let mongoServer, app, inviteCode, Match, User;
const people = {};
const APP = { 'X-Requested-With': 'handler' };
const auth = (key) => ({ Authorization: `Bearer ${people[key].token}` });
const all = (n) => ({ pace: n, attack: n, passing: n, defence: n, physical: n, goalkeeping: n });
const id = (key) => people[key].playerId;

const signUp = async (key, extra = {}) => {
    const res = await request(app).post('/api/auth/register').send({
        email: `${key}@test.dev`, password: 'secret123', name: key, phone: '+20 100 000 0000', position: 'MID',
        selfRating: all(70), consent: true, inviteCode, ...extra
    });
    expect(res.status).toBe(201);
    people[key] = { token: res.body.accessToken, playerId: res.body.player._id, cookie: res.headers['set-cookie'] };
};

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
}, 120000);

afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer?.stop();
});

describe('changing the password', () => {
    it('ends every session at once, this one included', async () => {
        const res = await request(app).put('/api/me/password').set(auth('ali')).send({ currentPassword: 'secret123', newPassword: 'another123' });
        expect(res.status).toBe(200);
        // The access token stops working straight away, and the refresh cookie can't make a new one.
        expect((await request(app).get('/api/me').set(auth('ali'))).status).toBe(401);
        expect((await request(app).post('/api/auth/refresh').set(APP).set('Cookie', people.ali.cookie)).status).toBe(401);
        const again = await request(app).post('/api/auth/login').send({ email: 'ali@test.dev', password: 'another123' });
        expect(again.status).toBe(200);
        expect((await request(app).get('/api/me').set({ Authorization: `Bearer ${again.body.accessToken}` })).status).toBe(200);
    });
});

describe('ratings', () => {
    it('are refused once the window has closed, even before the round is finalized', async () => {
        const boss = await User.findOne({ email: 'boss@test.dev' });
        const match = await Match.create({
            createdBy: boss._id, place: 'Pitch', kickoff: new Date(Date.now() - 86400000 * 4), status: 'completed',
            teamA: [id('omar'), id('seif')], teamB: [id('boss')], score: { a: 1, b: 0 }, ratingsFinalized: false,
            ratingsClosesAt: new Date(Date.now() - 1000),
            ratingAssignments: [{ rater: id('omar'), ratees: [id('seif')], done: false }]
        });
        const res = await request(app).post(`/api/matches/${match._id}/ratings`).set(auth('omar'))
            .send({ ratings: [{ ratee: id('seif'), levels: all(90), playAgain: true }] });
        expect(res.status).toBe(400);
    });
});

describe('phone notifications', () => {
    const endpoint = 'https://push.example.com/shared-phone';
    const sub = (letter) => ({ subscription: { endpoint, keys: { p256dh: letter.repeat(40), auth: letter.repeat(20) } } });
    const subscribed = async (email) => (await User.findOne({ email }).select('+pushSubscriptions')).pushSubscriptions.length;

    it('cannot be taken over by someone who only knows the address', async () => {
        await request(app).post('/api/me/push').set(auth('omar')).send(sub('a'));
        expect((await request(app).post('/api/me/push').set(auth('seif')).send(sub('b'))).status).toBe(200);
        expect(await subscribed('omar@test.dev')).toBe(1);
    });

    it('still moves with the phone when someone else signs in on it', async () => {
        await request(app).post('/api/me/push').set(auth('seif')).send(sub('a'));
        expect(await subscribed('omar@test.dev')).toBe(0);
        expect(await subscribed('seif@test.dev')).toBe(1);
    });
});
