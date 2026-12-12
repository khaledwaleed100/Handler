import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';

/** The organizer changes a match's time or place; players are told and reminded for the new one. */
let mongoServer, app, inviteCode, Match, Notification;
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
const inDays = (n) => new Date(Date.now() + n * 86400000);
const changed = async (key) => (await request(app).get('/api/me/notifications').set(auth(key))).body.items.filter(n => n.title === 'Match changed');
/** Messages are sent in the background: give them a moment. */
const settle = () => new Promise(r => setTimeout(r, 700));
const create = async () => (await request(app).post('/api/matches').set(auth('boss')).send({ place: 'Old Pitch', kickoff: inDays(3).toISOString() })).body;
const edit = (key, matchId, body) => request(app).put(`/api/matches/${matchId}`).set(auth(key)).send(body);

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
    ({ default: Notification } = await import('../models/Notification.js'));
    await signUp('boss', { inviteCode: undefined, setupCode: 'setup-code-1234' });
    inviteCode = (await request(app).get('/api/organizer/invite').set(auth('boss'))).body.inviteCode;
    for (const key of ['omar', 'seif', 'ali']) await signUp(key);
}, 120000);

afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer?.stop();
});

describe('editing a match', () => {
    it('changes the time and place, keeping teams and replies', async () => {
        const match = await create();
        await request(app).post(`/api/matches/${match._id}/rsvp`).set(auth('omar')).send({ status: 'in' });
        await request(app).post(`/api/matches/${match._id}/rsvp`).set(auth('seif')).send({ status: 'in' });
        expect((await request(app).put(`/api/matches/${match._id}/teams`).set(auth('boss')).send({ teamA: [id('omar')], teamB: [id('seif')], publish: true })).status).toBe(200);
        const kickoff = inDays(5).toISOString();
        const res = await edit('boss', match._id, { place: 'New Pitch', kickoff });
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ place: 'New Pitch', teamsPublished: true, teamA: [id('omar')] });
        expect(new Date(res.body.kickoff).toISOString()).toBe(kickoff);
        expect(res.body.rsvp.confirmed).toContain(id('omar'));
    });

    it('is for the organizer only', async () => {
        const match = await create();
        expect((await edit('omar', match._id, { place: 'Mine' })).status).toBe(403);
    });

    it('tells everyone who has not said no, when asked to', async () => {
        const match = await create();
        await request(app).post(`/api/matches/${match._id}/rsvp`).set(auth('omar')).send({ status: 'in' });
        await request(app).post(`/api/matches/${match._id}/rsvp`).set(auth('seif')).send({ status: 'out' });
        await Notification.deleteMany({});
        expect((await edit('boss', match._id, { place: 'New Pitch', tell: true })).status).toBe(200);
        await settle();
        expect((await changed('omar'))[0].body).toContain('New Pitch');
        expect(await changed('ali')).toHaveLength(1); // not answered yet
        expect(await changed('seif')).toHaveLength(0);
        expect(await changed('boss')).toHaveLength(0);
    });

    it('says nothing when not asked, or when the time and place did not change', async () => {
        const match = await create();
        await Notification.deleteMany({});
        await edit('boss', match._id, { place: 'Quiet Pitch' });
        await edit('boss', match._id, { capacity: 12, place: 'Quiet Pitch', kickoff: match.kickoff, tell: true });
        await settle();
        expect(await changed('ali')).toHaveLength(0);
    });

    it('sends the automatic reminders again for a new time', async () => {
        const match = await create();
        await Match.updateOne({ _id: match._id }, { $set: { notifications: [{ kind: 'auto24', at: new Date(), recipients: 3 }, { kind: 'ask', at: new Date(), recipients: 2 }] } });
        await edit('boss', match._id, { place: 'Somewhere else' });
        expect((await Match.findById(match._id).lean()).notifications.map(n => n.kind)).toEqual(['auto24', 'ask']);
        await edit('boss', match._id, { kickoff: inDays(6).toISOString() });
        expect((await Match.findById(match._id).lean()).notifications.map(n => n.kind)).toEqual(['ask']);
    });
});
