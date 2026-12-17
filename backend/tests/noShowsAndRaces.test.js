import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';

/**
 * Someone marked as a no-show gets nothing from that match, and two recalculations running at the same
 * moment cannot wipe a match's ratings. (Database tests: they run in CI.)
 */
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
    const user = await mongoose.model('User').findOne({ email: 'boss@test.dev' });
    return Match.create({
        createdBy: user._id, place: `Pitch ${n}`, kickoff: new Date(Date.now() - (20 - n) * day), status: 'completed',
        teamA: [id('omar'), id('seif')], teamB: [id('ali'), id('nour')], score: { a: 3, b: 1 }, ...extra
    });
};
const player = (key) => Player.findById(id(key)).lean();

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
    for (const key of ['omar', 'seif', 'ali', 'nour']) await signUp(key);
}, 120000);

afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer?.stop();
});

describe('a no-show', () => {
    it('gets no matches, result, Elo or goals from that match, and the others still do', async () => {
        await newMatch(1, {
            attendance: [{ player: id('seif'), state: 'no_show' }],
            stats: [{ player: id('seif'), goals: 2 }, { player: id('omar'), goals: 1 }]
        });
        await standings.recomputeStandings();
        const seif = await player('seif'), omar = await player('omar'), ali = await player('ali');
        expect(seif.stats).toMatchObject({ matches: 0, wins: 0, losses: 0, goals: 0 });
        expect(seif.elo).toBe(1000);
        expect(seif.reliability.noShow).toBe(1);
        expect(omar.stats).toMatchObject({ matches: 1, wins: 1, goals: 1 });
        expect(ali.stats).toMatchObject({ matches: 1, losses: 1 });
    });

    it('counts as having played when they disputed it and the organizer accepted', async () => {
        await Match.deleteMany();
        await newMatch(2, { attendance: [{ player: id('seif'), state: 'no_show', dispute: { state: 'accepted' } }] });
        await standings.recomputeStandings();
        expect((await player('seif')).stats).toMatchObject({ matches: 1, wins: 1 });
    });

    it('leaves the rating round when marked after the result', async () => {
        await Match.deleteMany();
        const match = await newMatch(3, {
            ratingsFinalized: false, ratingsClosesAt: new Date(Date.now() + day),
            ratingAssignments: [
                { rater: id('omar'), ratees: [id('seif'), id('ali')], done: false },
                { rater: id('seif'), ratees: [id('omar')], done: false }
            ]
        });
        const res = await request(app).post(`/api/matches/${match._id}/checkin`).set(auth('boss')).send({ playerId: id('seif'), state: 'no_show' });
        expect(res.status).toBe(200);
        const saved = await Match.findById(match._id).lean();
        expect(saved.ratingAssignments).toHaveLength(1);
        expect(saved.ratingAssignments[0].ratees.map(String)).toEqual([id('ali')]);
    });
});

describe('two recalculations at once', () => {
    it('leave one intact summary and Player of the Match, with the votes erased once', async () => {
        await Match.deleteMany();
        const match = await newMatch(4, { ratingsFinalized: true, voteRules: 3, stats: [] });
        const levels = (n) => all(n);
        const votes = [];
        for (const rater of ['omar', 'seif', 'ali', 'nour']) {
            for (const ratee of ['omar', 'seif', 'ali', 'nour']) {
                if (rater === ratee) continue;
                votes.push({ match: match._id, rater: id(rater), ratee: id(ratee), levels: levels(ratee === 'ali' ? 85 : 70), from: all(70), playAgain: true });
            }
        }
        await PeerRating.insertMany(votes);
        await Promise.all([standings.recomputeStandings(), standings.recomputeStandings(), standings.recomputeStandings()]);
        const saved = await Match.findById(match._id).select('+peerSummary').lean();
        expect(saved.ratingsSummarized).toBe(true);
        expect(saved.peerSummary).toHaveLength(4);
        expect(String(saved.mvp)).toBe(id('ali'));
        expect(await PeerRating.countDocuments({ match: match._id })).toBe(0);
    });
});
