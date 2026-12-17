import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';

/** Votes are erased once counted: ratings stay the same, and nothing says who said what. */
let mongoServer, app, inviteCode, Match, PeerRating, Player, standings;
const people = {};
const day = 24 * 3600 * 1000;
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

const newMatch = async (n, extra) => {
    const squad = Object.keys(people).map(id);
    const user = await mongoose.model('User').findOne({ email: 'boss@test.dev' });
    return Match.create({
        createdBy: user._id, place: `Pitch ${n}`, kickoff: new Date(Date.now() - (10 - n) * day), status: 'completed',
        teamA: squad.slice(0, 2), teamB: squad.slice(2), score: { a: 2, b: 1 }, ...extra
    });
};
const snapshot = async () => (await Player.find().sort({ name: 1 }).lean()).map(p => ({ name: p.name, overall: p.overall, attrs: p.attrs }));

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
    standings = await import('../services/standingsService.js');
    await signUp('boss', { inviteCode: undefined, setupCode: 'setup-code-1234' });
    inviteCode = (await request(app).get('/api/organizer/invite').set(auth('boss'))).body.inviteCode;
    for (const key of ['omar', 'seif', 'ali']) await signUp(key);
}, 120000);

afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer?.stop();
});

describe('votes from before the new rules', () => {
    beforeAll(async () => {
        for (const n of [1, 2, 3]) {
            const match = await newMatch(n, { ratingsFinalized: true, mvpVotes: [{ voter: id('omar'), for: id('seif') }], mvp: id('seif') });
            await PeerRating.insertMany([['seif', 'omar', 2], ['ali', 'omar', 2], ['omar', 'seif', 4], ['ali', 'seif', 4], ['omar', 'ali', 3]]
                .map(([rater, ratee, answer]) => ({ match: match._id, rater: id(rater), ratee: id(ratee), scores: all(answer) })));
            await standings.recomputeStandings();
        }
    });

    it('are left alone until the erase script is run', async () => {
        await standings.recomputeStandings();
        expect(await PeerRating.countDocuments()).toBe(15);
    });

    it('a dry run changes nothing', async () => {
        const report = await standings.eraseVotes();
        expect(report).toMatchObject({ applied: false, votes: 15, matches: 3, changed: 0 });
        expect(await PeerRating.countDocuments()).toBe(15);
    });

    it('are erased without moving anybody\'s rating', async () => {
        const before = await snapshot();
        const report = await standings.eraseVotes({ apply: true });
        expect(report).toMatchObject({ applied: true, votes: 15, matches: 3 });
        expect(await PeerRating.countDocuments()).toBe(0);
        await standings.recomputeStandings();
        expect(await snapshot()).toEqual(before);
        const match = await Match.findOne().select('+peerSummary').lean();
        expect(match.mvpVotes).toHaveLength(0);
        expect(String(match.mvp)).toBe(id('seif'));
        expect(match.peerSummary).toHaveLength(3);
        const omar = match.peerSummary.find(s => String(s.player) === id('omar'));
        expect(omar.score).toBeCloseTo(53);
        expect(JSON.stringify(match.peerSummary)).not.toMatch(/rater/);
    });
});

describe('a new match', () => {
    it('keeps only an anonymous summary once the round closes', async () => {
        const match = await newMatch(4, {
            ratingsFinalized: false, ratingsClosesAt: new Date(Date.now() + day),
            ratingAssignments: [{ rater: id('omar'), ratees: [id('seif')], done: false }]
        });
        const res = await request(app).post(`/api/matches/${match._id}/ratings`).set(auth('omar'))
            .send({ ratings: [{ ratee: id('seif'), levels: all(80), playAgain: true }] });
        expect(res.status).toBe(200);
        expect(await PeerRating.countDocuments()).toBe(0);
        const saved = await Match.findById(match._id).select('+peerSummary').lean();
        expect(saved.ratingsFinalized).toBe(true);
        expect(saved.peerSummary).toHaveLength(1);
        // One vote: counted, but it makes no match rating and moves nothing (it could be read off the result).
        expect(saved.peerSummary[0]).toMatchObject({ votes: 1, score: null, said: {} });
    });

    it('never sends the summary to players', async () => {
        const past = await request(app).get('/api/matches?scope=past').set(auth('omar'));
        const report = await request(app).get(`/api/organizer/players/${id('seif')}/report`).set(auth('boss'));
        for (const res of [past, report]) {
            expect(res.status).toBe(200);
            expect(JSON.stringify(res.body)).not.toMatch(/peerSummary|"rater"|"ratee"|mvpVotes/);
        }
    });

    it('has no vote screens left for the organizer', async () => {
        for (const url of ['/api/organizer/ratings', '/api/organizer/ratings/flags', `/api/organizer/players/${id('seif')}/ratings`]) {
            expect((await request(app).get(url).set(auth('boss'))).status).toBe(404);
        }
    });
});
