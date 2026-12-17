import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';

/** Everything the app tells a person is kept for them, private, until read and afterwards. */
let mongoServer, app, inviteCode, push;
const people = {};
const auth = (key) => ({ Authorization: `Bearer ${people[key].token}` });
const all = (n) => ({ pace: n, attack: n, passing: n, defence: n, physical: n, goalkeeping: n });

const signUp = async (key, extra = {}) => {
    const res = await request(app).post('/api/auth/register').send({
        email: `${key}@test.dev`, password: 'secret123', name: key, phone: '+20 100 000 0000', position: 'MID',
        selfRating: all(70), consent: true, inviteCode, ...extra
    });
    expect(res.status).toBe(201);
    people[key] = { token: res.body.accessToken, playerId: res.body.player._id };
};
const inbox = async (key) => (await request(app).get('/api/me/notifications').set(auth(key))).body;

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
    push = await import('../services/pushService.js');
    await signUp('boss', { inviteCode: undefined, setupCode: 'setup-code-1234' });
    inviteCode = (await request(app).get('/api/organizer/invite').set(auth('boss'))).body.inviteCode;
    for (const key of ['omar', 'seif']) await signUp(key);
}, 120000);

afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer?.stop();
});

describe('the updates inbox', () => {
    it('keeps what was sent, newest first, for that person only, even with notifications off', async () => {
        await push.notifyPlayers([people.omar.playerId], { title: 'First', body: 'one', url: '/matches' });
        await push.notifyPlayers([people.omar.playerId], { title: 'Second', body: 'two', url: '/me' });
        const mine = await inbox('omar');
        expect(mine.unread).toBe(2);
        expect(mine.items.map(n => n.title)).toEqual(['Second', 'First']);
        expect(mine.items[0]).toMatchObject({ body: 'two', url: '/me', read: false });
        expect((await inbox('seif')).items.map(n => n.title)).not.toContain('First');
    });

    it('is marked read all at once, and the history stays', async () => {
        expect((await request(app).post('/api/me/notifications/read').set(auth('omar'))).status).toBe(200);
        const mine = await inbox('omar');
        expect(mine.unread).toBe(0);
        expect(mine.items.length).toBeGreaterThanOrEqual(2);
    });

    it('lists announcements, even ones sent without a phone notification', async () => {
        const res = await request(app).post('/api/organizer/announcements').set(auth('boss')).send({ title: 'New pitch', body: 'We move to the new pitch.', push: false, email: false });
        expect(res.status).toBeLessThan(300);
        expect((await inbox('seif')).items.map(n => n.title)).toContain('New pitch');
    });

    it('writes each person their own language, by phone, inbox and the quiet inbox-only messages', async () => {
        expect((await request(app).put('/api/me').set(auth('seif')).send({ lang: 'ar' })).status).toBe(200);
        await push.notifyPlayers([people.omar.playerId, people.seif.playerId], { key: 'teamsOut', vars: { place: 'Pitch 4' }, url: '/matches' });
        const users = (await mongoose.model('Player').find({ _id: { $in: [people.seif.playerId] } }).lean()).map(p => p.user);
        await push.keepInInbox(users, { key: 'kudos', vars: { place: 'Pitch 4' }, url: '/matches' });
        expect((await inbox('omar')).items[0].title).toBe('Teams are out 👕');
        const seif = (await inbox('seif')).items.map(n => n.title);
        expect(seif).toEqual(expect.arrayContaining(['جالك تقدير 👏', 'الفرق نزلت 👕']));
    });

    it('needs a sign-in', async () => {
        expect((await request(app).get('/api/me/notifications')).status).toBe(401);
    });
});
