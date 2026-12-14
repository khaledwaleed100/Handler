import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';

/** Deleting a match puts it in the recycle bin for two days, and the organizer can put it back. */
let mongoServer, app, inviteCode, Match, Trash, PeerRating;
const people = {};
const HOUR = 3600 * 1000;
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
const overall = async (key) => ((await request(app).get('/api/organizer/overview').set(auth('boss'))).body.members.find(m => m._id === people[key].playerId)).overall;
const trash = async () => (await request(app).get('/api/organizer/trash').set(auth('boss'))).body;
const played = (extra = {}) => Match.create({
    createdBy: new mongoose.Types.ObjectId(), place: 'Old Pitch', kickoff: new Date(Date.now() - 3 * 24 * HOUR), status: 'completed',
    teamA: [people.omar.playerId], teamB: [people.seif.playerId], score: { a: 3, b: 0 }, stats: [{ player: people.omar.playerId, goals: 3 }], ...extra
});

beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    process.env.MONGO_URI = mongoServer.getUri();
    process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1';
    process.env.REFRESH_TOKEN_SECRET = 'test-refresh-test-refresh-test-refresh-1';
    process.env.ORGANIZER_EMAIL = 'boss@test.dev';
    process.env.ORGANIZER_SETUP_CODE = 'setup-code-1234';
    process.env.PORT = '0';
    for (const k of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET', 'GMAIL_USER', 'GMAIL_APP_PASSWORD', 'BREVO_API_KEY', 'EMAIL_FROM', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'GOOGLE_CLIENT_ID']) process.env[k] = '';
    app = (await import('../server.js')).default;
    await mongoose.connection.asPromise();
    ({ default: Match } = await import('../models/Match.js'));
    ({ default: Trash } = await import('../models/Trash.js'));
    ({ default: PeerRating } = await import('../models/PeerRating.js'));
    await signUp('boss', { inviteCode: undefined, setupCode: 'setup-code-1234' });
    inviteCode = (await request(app).get('/api/organizer/invite').set(auth('boss'))).body.inviteCode;
    for (const key of ['omar', 'seif']) await signUp(key);
}, 120000);

afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer?.stop();
});

describe('Recycle bin', () => {
    it('empties itself: entries expire two days after they were deleted', async () => {
        await Trash.init();
        const index = (await Trash.collection.indexes()).find(i => i.key.deletedAt === 1);
        expect(index.expireAfterSeconds).toBe(2 * 24 * 3600);
    });

    it('keeps a deleted match, and puts it back as it was, ratings included', async () => {
        const match = await played({ peerSummary: [{ player: people.seif.playerId, raters: 4 }] });
        await request(app).get('/api/organizer/overview').set(auth('boss')); // ratings are up to date
        const { recomputeStandings } = await import('../services/standingsService.js');
        await recomputeStandings();
        const before = { omar: await overall('omar'), seif: await overall('seif') };

        expect((await request(app).delete(`/api/matches/${match._id}`).set(auth('boss'))).status).toBe(200);
        expect(await Match.exists({ _id: match._id })).toBeNull();
        const items = await trash();
        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({ label: 'Old Pitch', status: 'completed' });

        const restored = await request(app).post(`/api/organizer/trash/${items[0]._id}/restore`).set(auth('boss'));
        expect(restored.status).toBe(200);
        const back = await Match.findById(match._id).select('+peerSummary').lean();
        expect(back).toMatchObject({ place: 'Old Pitch', status: 'completed', score: { a: 3, b: 0 } });
        expect(back.teamA.map(String)).toEqual([people.omar.playerId]);
        expect(back.peerSummary).toHaveLength(1);
        expect(await trash()).toHaveLength(0);
        expect({ omar: await overall('omar'), seif: await overall('seif') }).toEqual(before);
    });

    it('also keeps the votes that were still waiting on the match', async () => {
        const match = await played({ status: 'completed', ratingsFinalized: false });
        await PeerRating.create({
            match: match._id, rater: people.omar.playerId, ratee: people.seif.playerId,
            levels: { pace: 60, attack: 60, passing: 60, defence: 60, physical: 60, goalkeeping: 60 },
            from: { pace: 60, attack: 60, passing: 60, defence: 60, physical: 60, goalkeeping: 60 }
        });
        await request(app).delete(`/api/matches/${match._id}`).set(auth('boss'));
        expect(await PeerRating.countDocuments({ match: match._id })).toBe(0);
        const [item] = await trash();
        await request(app).post(`/api/organizer/trash/${item._id}/restore`).set(auth('boss'));
        expect(await PeerRating.countDocuments({ match: match._id })).toBe(1);
    });

    it('leaves out players who left the group meanwhile', async () => {
        const match = await played();
        await request(app).delete(`/api/matches/${match._id}`).set(auth('boss'));
        await signUp('ali');
        await request(app).delete(`/api/organizer/players/${people.ali.playerId}`).set(auth('boss'));
        // Seif leaves the group while the match is in the bin.
        await request(app).delete(`/api/organizer/players/${people.seif.playerId}`).set(auth('boss'));
        const [item] = await trash();
        expect((await request(app).post(`/api/organizer/trash/${item._id}/restore`).set(auth('boss'))).status).toBe(200);
        const back = await Match.findById(match._id).lean();
        expect(back.teamB).toEqual([]);
        expect(back.teamA.map(String)).toEqual([people.omar.playerId]);
    });

    it('is for the organizer only, and a restored match can\'t be restored twice', async () => {
        expect((await request(app).get('/api/organizer/trash').set(auth('omar'))).status).toBe(403);
        const match = await played({ teamA: [people.omar.playerId], teamB: [] });
        await request(app).delete(`/api/matches/${match._id}`).set(auth('boss'));
        const [item] = await trash();
        expect((await request(app).post(`/api/organizer/trash/${item._id}/restore`).set(auth('omar'))).status).toBe(403);
        expect((await request(app).post(`/api/organizer/trash/${item._id}/restore`).set(auth('boss'))).status).toBe(200);
        expect((await request(app).post(`/api/organizer/trash/${item._id}/restore`).set(auth('boss'))).status).toBe(404);
        expect((await request(app).post('/api/organizer/trash/not-an-id/restore').set(auth('boss'))).status).toBe(400);
    });
});
