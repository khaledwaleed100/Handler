import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';

/** The organizer sees every vote by name, ignores the ones he doesn't trust, and recalculates. */
let mongoServer;
let app;
let inviteCode;
let Match, PeerRating, Player;
const people = {};
const day = 24 * 3600 * 1000;
const auth = (key) => ({ Authorization: `Bearer ${people[key].token}` });
const SELF = { pace: 70, attack: 70, passing: 70, defence: 70, physical: 70, goalkeeping: 70 };
const all = (n) => ({ pace: n, attack: n, passing: n, defence: n, physical: n, goalkeeping: n });

const signUp = async (key, extra = {}) => {
    const res = await request(app).post('/api/auth/register').send({
        email: `${key}@test.dev`, password: 'secret123', name: key, phone: '+20 100 000 0000', position: 'MID',
        selfRating: SELF, consent: true, inviteCode, ...extra
    });
    expect(res.status).toBe(201);
    people[key] = { token: res.body.accessToken, playerId: res.body.player._id, userId: res.body.user?._id };
};
const id = (key) => people[key].playerId;

/** A finished match with its votes: votes = [[rater, ratee, answer (2 below, 3 average, 4 above)], ...] */
const playedMatch = async (n, votes) => {
    const squad = Object.keys(people).map(id);
    const user = await mongoose.model('User').findOne({ email: 'boss@test.dev' });
    const match = await Match.create({
        createdBy: user._id, place: `Pitch ${n}`, kickoff: new Date(Date.now() - (10 - n) * day), status: 'completed',
        teamA: squad.slice(0, 2), teamB: squad.slice(2), score: { a: 2, b: 1 }, ratingsFinalized: true,
        ratingAssignments: [...new Set(votes.map(v => v[0]))].map(r => ({ rater: id(r), ratees: [], done: true }))
    });
    await PeerRating.insertMany(votes.map(([rater, ratee, answer]) => ({ match: match._id, rater: id(rater), ratee: id(ratee), scores: all(answer) })));
    return match;
};
const overall = async (key) => (await Player.findById(id(key)).lean()).overall;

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
    ({ default: PeerRating } = await import('../models/PeerRating.js'));
    ({ default: Player } = await import('../models/Player.js'));
    await signUp('boss', { inviteCode: undefined, setupCode: 'setup-code-1234' });
    inviteCode = (await request(app).get('/api/organizer/invite').set(auth('boss'))).body.inviteCode;
    for (const key of ['omar', 'seif', 'ali', 'hana']) await signUp(key);
}, 120000);

afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer?.stop();
});

describe('Votes, seen by the organizer', () => {
    let match;

    it('are visible by name to the organizer only', async () => {
        // Omar is rated "above" by Seif and Ali, and "below" by Hana; Ali is rated "above" by Seif and "below" by
        // Hana; the organizer is rated "below" by Omar.
        match = await playedMatch(1, [['seif', 'omar', 4], ['ali', 'omar', 4], ['hana', 'omar', 2], ['omar', 'boss', 2], ['seif', 'ali', 4], ['hana', 'ali', 2]]);
        expect((await request(app).get('/api/organizer/ratings').set(auth('omar'))).status).toBe(403);
        expect((await request(app).get(`/api/organizer/ratings/matches/${match._id}`).set(auth('seif'))).status).toBe(403);

        const list = (await request(app).get('/api/organizer/ratings').set(auth('boss'))).body;
        expect(list.matches[0]).toMatchObject({ _id: String(match._id), votes: 6, ignored: 0 });
        const detail = (await request(app).get(`/api/organizer/ratings/matches/${match._id}`).set(auth('boss'))).body;
        expect(detail.raters.map(r => r.rater.name).sort()).toEqual(['ali', 'hana', 'omar', 'seif']);
        const hana = detail.raters.find(r => r.rater.name === 'hana');
        expect(hana.votes[0]).toMatchObject({ ratee: { name: 'omar' }, ignored: null, aboutMe: false });
        expect(hana.votes[0].scores.pace).toBe('below');
        // Votes about the organizer are shown to him too, marked as being about him.
        expect(detail.raters.find(r => r.rater.name === 'omar').votes[0]).toMatchObject({ ratee: { name: 'boss' }, aboutMe: true });
    });

    it('show what teammates said about one player', async () => {
        const res = (await request(app).get(`/api/organizer/players/${id('omar')}/ratings`).set(auth('boss'))).body;
        expect(res.player.name).toBe('omar');
        expect(res.matches[0].votes.map(v => v.rater.name).sort()).toEqual(['ali', 'hana', 'seif']);
        expect((await request(app).get(`/api/organizer/players/${id('omar')}/ratings`).set(auth('ali'))).status).toBe(403);
    });

    it('can be ignored and restored, and recalculating shows who would change before it does', async () => {
        // With only two voters on Ali, one "above" and one "below", Hana's vote really moves him.
        const hanaVote = (await PeerRating.findOne({ match: match._id, rater: id('hana'), ratee: id('ali') }))._id;
        // Where Ali stands with every vote counted (touching his votes makes him jump to it).
        await request(app).put(`/api/organizer/ratings/${hanaVote}/ignore`).set(auth('boss')).send({ ignored: false });
        await request(app).post('/api/organizer/recalculate').set(auth('boss')).send({});
        const before = await overall('ali');
        const omarBefore = await overall('omar');
        expect((await request(app).put(`/api/organizer/ratings/${hanaVote}/ignore`).set(auth('omar')).send({ ignored: true })).status).toBe(403);
        const ignored = await request(app).put(`/api/organizer/ratings/${hanaVote}/ignore`).set(auth('boss')).send({ ignored: true, reason: 'a grudge' });
        expect(ignored.status).toBe(200);
        expect((await request(app).get('/api/organizer/ratings').set(auth('boss'))).body).toMatchObject({ dirty: true, ignoredTotal: 1 });

        // Nothing changes until he recalculates; the preview says who would.
        expect(await overall('ali')).toBe(before);
        const preview = (await request(app).post('/api/organizer/recalculate').set(auth('boss')).send({ dryRun: true })).body;
        expect(preview.applied).toBe(false);
        const row = preview.changes.find(c => c.playerId === id('ali'));
        expect(row).toBeTruthy();
        expect(row.to).toBeGreaterThan(row.from);
        // Only the player whose votes were touched is in the list.
        expect(preview.changes.map(c => c.playerId)).toEqual([id('ali')]);
        expect(await overall('ali')).toBe(before); // a preview saves nothing

        const done = (await request(app).post('/api/organizer/recalculate').set(auth('boss')).send({})).body;
        expect(done.applied).toBe(true);
        expect(await overall('ali')).toBe(row.to);
        expect((await request(app).get('/api/organizer/ratings').set(auth('boss'))).body.dirty).toBe(false);

        // Undo: restore the vote and recalculate, and he is back where he was.
        await request(app).put(`/api/organizer/ratings/${hanaVote}/ignore`).set(auth('boss')).send({ ignored: false });
        await request(app).post('/api/organizer/recalculate').set(auth('boss')).send({});
        expect(await overall('ali')).toBe(before);
        expect(await overall('omar')).toBe(omarBefore);
    });

    it('lets the organizer ignore votes about himself too', async () => {
        const aboutBoss = (await PeerRating.findOne({ match: match._id, ratee: id('boss') }))._id;
        const res = await request(app).put(`/api/organizer/ratings/${aboutBoss}/ignore`).set(auth('boss')).send({ ignored: true });
        expect(res.status).toBe(200);
        expect((await PeerRating.findById(aboutBoss).lean()).ignored.at).toBeTruthy();
        await request(app).put(`/api/organizer/ratings/${aboutBoss}/ignore`).set(auth('boss')).send({ ignored: false });
        expect((await PeerRating.findById(aboutBoss).lean()).ignored).toBeUndefined();
    });

    it('can ignore everything one voter said about one player at once', async () => {
        const res = await request(app).put('/api/organizer/ratings/ignore').set(auth('boss')).send({ rater: id('seif'), ratee: id('omar'), ignored: true });
        expect(res.body.changed).toBe(1);
        expect((await request(app).put('/api/organizer/ratings/ignore').set(auth('boss')).send({ rater: 'nope', ratee: id('omar'), ignored: true })).status).toBe(400);
        await request(app).put('/api/organizer/ratings/ignore').set(auth('boss')).send({ rater: id('seif'), ratee: id('omar'), ignored: false });
    });

    it('flags a voter who keeps rating the same player far from everyone else', async () => {
        // Hana rates Omar "below" in three matches where Seif and Ali rate him "above".
        await playedMatch(2, [['seif', 'omar', 4], ['ali', 'omar', 4], ['hana', 'omar', 2]]);
        await playedMatch(3, [['seif', 'omar', 4], ['ali', 'omar', 4], ['hana', 'omar', 2]]);
        const found = (await request(app).get('/api/organizer/ratings/flags').set(auth('boss'))).body;
        const f = found.find(x => x.rater.name === 'hana' && x.ratee.name === 'omar');
        expect(f).toMatchObject({ type: 'harsh', matches: 3, ignored: false });
        expect(f.diff).toBeLessThan(-8);
        expect((await request(app).get('/api/organizer/ratings/flags').set(auth('ali'))).status).toBe(403);
    });

    it('stay hidden from other players everywhere they can look', async () => {
        for (const path of ['/api/players', `/api/players/${id('omar')}`, `/api/matches/${match._id}`, '/api/me']) {
            const body = JSON.stringify((await request(app).get(path).set(auth('hana'))).body);
            expect(body).not.toMatch(/"rater"|"ratee"|ignored/);
        }
    });
});
