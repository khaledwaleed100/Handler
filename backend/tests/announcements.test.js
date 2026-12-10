import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';

/** "What's new": the organizer announces, everyone reads, the organizer sees who has seen it. */
let mongoServer;
let app;
let inviteCode;
const people = {};
const auth = (key) => ({ Authorization: `Bearer ${people[key].token}` });
const SELF = { pace: 70, attack: 70, passing: 70, defence: 70, physical: 70, goalkeeping: 70 };

const signUp = async (key, extra = {}) => {
    const res = await request(app).post('/api/auth/register').send({
        email: `${key}@test.dev`, password: 'secret123', name: key, phone: '+20 100 000 0000', position: 'MID',
        selfRating: SELF, consent: true, inviteCode, ...extra
    });
    expect(res.status).toBe(201);
    people[key] = { token: res.body.accessToken, playerId: res.body.player._id };
};
const post = (body = {}) => request(app).post('/api/organizer/announcements').set(auth('boss')).send({ title: 'Photo zoom', body: 'Press a photo to see it bigger.', ...body });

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
    await signUp('boss', { inviteCode: undefined, setupCode: 'setup-code-1234' });
    inviteCode = (await request(app).get('/api/organizer/invite').set(auth('boss'))).body.inviteCode;
    for (const key of ['omar', 'seif', 'ali']) await signUp(key);
}, 120000);

afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer?.stop();
});

describe('Announcements', () => {
    let id;

    it('is written by the organizer only, and validated', async () => {
        expect((await request(app).post('/api/organizer/announcements').set(auth('omar')).send({ title: 'Hi', body: 'There' })).status).toBe(403);
        expect((await post({ title: '' })).status).toBe(400);
        expect((await post({ body: 'x' })).status).toBe(400);
        // Arabic is both or neither.
        expect((await post({ titleAr: 'عنوان' })).status).toBe(400);
        const res = await post({ titleAr: 'تكبير الصورة', bodyAr: 'اضغط على الصورة لتراها أكبر.' });
        expect(res.status).toBe(201);
        expect(res.body.pushed).toBe(false);
        id = res.body.announcement._id;
        expect(res.body.announcement).toMatchObject({ seenCount: 0, total: 3 }); // everyone but the organizer
    });

    it('lets every member read it, with only their own seen flag', async () => {
        const list = (await request(app).get('/api/announcements').set(auth('omar'))).body;
        expect(list[0]).toMatchObject({ _id: id, title: 'Photo zoom', titleAr: 'تكبير الصورة', seen: false });
        // The organizer who wrote it never sees it as new.
        expect((await request(app).get('/api/announcements').set(auth('boss'))).body[0].seen).toBe(true);
        // Who else has seen it is never sent to members.
        expect(JSON.stringify(list)).not.toMatch(/seenBy|player"/);
    });

    it('records who has seen it once, however often it is reported', async () => {
        for (let i = 0; i < 3; i++) expect((await request(app).post(`/api/announcements/${id}/seen`).set(auth('omar'))).status).toBe(200);
        await request(app).post(`/api/announcements/${id}/seen`).set(auth('seif'));
        expect((await request(app).get('/api/announcements').set(auth('omar'))).body[0].seen).toBe(true);
        expect((await request(app).get('/api/announcements').set(auth('ali'))).body[0].seen).toBe(false);
        expect((await request(app).post('/api/announcements/not-an-id/seen').set(auth('omar'))).status).toBe(400);
    });

    it('shows the organizer who has seen it and who has not, and nobody else', async () => {
        const res = await request(app).get(`/api/organizer/announcements/${id}/seen`).set(auth('boss'));
        expect(res.status).toBe(200);
        expect(res.body.total).toBe(3);
        expect(res.body.seen.map(p => p._id).sort()).toEqual([people.omar.playerId, people.seif.playerId].sort());
        expect(res.body.notYet.map(p => p._id)).toEqual([people.ali.playerId]);
        expect((await request(app).get(`/api/organizer/announcements/${id}/seen`).set(auth('omar'))).status).toBe(403);
        const row = (await request(app).get('/api/organizer/announcements').set(auth('boss'))).body[0];
        expect(row).toMatchObject({ _id: id, seenCount: 2, total: 3 });
    });

    it('reminds only those who have not seen it, at most every 6 hours', async () => {
        const first = await request(app).post(`/api/organizer/announcements/${id}/remind`).set(auth('boss'));
        expect(first.status).toBe(200);
        expect(first.body.recipients).toBe(1);
        expect((await request(app).post(`/api/organizer/announcements/${id}/remind`).set(auth('boss'))).status).toBe(429);
        expect((await request(app).post(`/api/organizer/announcements/${id}/remind`).set(auth('omar'))).status).toBe(403);
    });

    it('does not remind when everyone has seen it', async () => {
        const all = (await post({ title: 'Second', body: 'Everyone sees this.' }));
        expect(all.status).toBe(201);
        for (const key of ['omar', 'seif', 'ali']) await request(app).post(`/api/announcements/${all.body.announcement._id}/seen`).set(auth(key));
        expect((await request(app).post(`/api/organizer/announcements/${all.body.announcement._id}/remind`).set(auth('boss'))).status).toBe(400);
    });

    it('allows one phone notification or email every 10 minutes', async () => {
        const first = await post({ title: 'With a notification', push: true });
        expect(first.status).toBe(201);
        expect(first.body.pushed).toBe(true);
        expect((await post({ title: 'Again too soon', push: true })).status).toBe(429);
        // Plain announcements (no notification) are not limited.
        expect((await post({ title: 'No notification' })).status).toBe(201);
        expect((await post({ title: 'Bad flag', push: 'yes' })).status).toBe(400);
    });

    it('can be deleted by the organizer', async () => {
        expect((await request(app).delete(`/api/organizer/announcements/${id}`).set(auth('omar'))).status).toBe(403);
        expect((await request(app).delete(`/api/organizer/announcements/${id}`).set(auth('boss'))).status).toBe(200);
        expect((await request(app).get('/api/announcements').set(auth('omar'))).body.some(a => a._id === id)).toBe(false);
        expect((await request(app).delete(`/api/organizer/announcements/${id}`).set(auth('boss'))).status).toBe(404);
    });
});
