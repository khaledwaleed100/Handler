import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { computeRatings, styleOf, levelOf, weekOf, LEVEL_OVERALL } from '../services/ratingService.js';

/** Who may vote and how much it counts, the automatic Team of the Week, and the best duo. */
let mongoServer;
let app;
let inviteCode;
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
    return res;
};
const overview = async () => (await request(app).get('/api/organizer/overview').set(auth('boss'))).body;
const member = async (key) => (await overview()).members.find(m => m._id === people[key].playerId);
const noNumbers = (player) => {
    for (const field of ['overall', 'attrs', 'selfRating', 'peer', 'resultsSkill', 'adjustment']) expect(player[field]).toBeUndefined();
};

beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    process.env.MONGO_URI = mongoServer.getUri();
    process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1';
    process.env.REFRESH_TOKEN_SECRET = 'test-refresh-test-refresh-test-refresh-1';
    process.env.ORGANIZER_EMAIL = 'boss@test.dev';
    process.env.ORGANIZER_SETUP_CODE = 'setup-code-1234';
    process.env.PORT = '0';
    // Never touch real services from tests (empty values aren't overwritten by .env).
    for (const k of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET', 'GMAIL_USER', 'GMAIL_APP_PASSWORD', 'BREVO_API_KEY', 'EMAIL_FROM', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'GOOGLE_CLIENT_ID']) process.env[k] = '';
    app = (await import('../server.js')).default;
    await mongoose.connection.asPromise();
    await signUp('boss', { inviteCode: undefined, setupCode: 'setup-code-1234' });
    inviteCode = (await request(app).get('/api/organizer/invite').set(auth('boss'))).body.inviteCode;
    for (const key of ['omar', 'seif', 'ali', 'tarek', 'ziad', 'karim', 'hany']) await signUp(key);
}, 120000);

afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer?.stop();
});

const DAY = 24 * HOUR;
const id = (key) => people[key].playerId;
const completed = (extra) => ({ createdBy: new mongoose.Types.ObjectId(), place: 'Test', status: 'completed', ratingsFinalized: true, ...extra });

describe('Who may vote, and how much it counts', () => {
    it('lets only players of the period vote, and weighs each vote by matches played', async () => {
        const { default: Match } = await import('../models/Match.js');
        const { default: Poll } = await import('../models/Poll.js');
        const base = Date.now() - 3 * DAY;
        // Omar played all three matches, Seif one, Ali none.
        const matches = await Promise.all([0, 1, 2].map(i => Match.create(completed({
            kickoff: new Date(base + i * HOUR), teamA: [id('omar'), ...(i === 0 ? [id('seif')] : [])], teamB: [id('tarek'), id('ziad')], score: { a: 1, b: 0 }
        }))));
        const poll = await Poll.create({ createdBy: new mongoose.Types.ObjectId(), title: 'Player of the Week', type: 'weekly',
            candidates: [id('tarek'), id('ziad')], matchesIncluded: matches.map(m => m._id) });
        const vote = (key, who) => request(app).post(`/api/polls/${poll._id}/vote`).set(auth(key)).send({ playerId: id(who) });

        expect((await vote('ali', 'tarek')).status).toBe(403);
        const seif = await vote('seif', 'tarek');
        expect(seif.status).toBe(200);
        expect(seif.body.voter).toMatchObject({ canVote: true, played: 1, weight: 0.33 });
        const omar = await vote('omar', 'ziad');
        expect(omar.body.voter.weight).toBe(1);
        // One full vote beats one third of a vote.
        expect(omar.body.candidates.find(c => c._id === id('ziad'))).toMatchObject({ points: 1, percent: 75 });
        expect(omar.body.candidates.find(c => c._id === id('tarek'))).toMatchObject({ points: 0.3, votes: 1 });
        // The organizer sees who voted and who still can, never for whom; players don't see it.
        expect(omar.body.turnout).toBeUndefined();
        const { body: polls } = await request(app).get('/api/polls').set(auth('boss'));
        const turnout = polls.find(p => p._id === String(poll._id)).turnout;
        expect(turnout.voted.map(v => v.name).sort()).toEqual(['omar', 'seif']);
        expect(turnout.notVoted.map(v => v.name).sort()).toEqual(['tarek', 'ziad']);
        expect(JSON.stringify(turnout)).not.toMatch(/tarek.*ziad.*playerId.*for/);
        const closed = await request(app).post(`/api/polls/${poll._id}/close`).set(auth('boss'));
        expect(closed.body.winnerId).toBe(id('ziad'));
    });

    it('needs six matches of the period to vote for Player of the Month', async () => {
        const { voterStanding } = await import('../services/pollService.js');
        const counts = new Map([['a', 6], ['b', 5], ['c', 12]]);
        expect(voterStanding('monthly', counts, 'a')).toMatchObject({ canVote: true, weight: 0.5 });
        expect(voterStanding('monthly', counts, 'b').canVote).toBe(false);
        expect(voterStanding('weekly', counts, 'b').canVote).toBe(true);
    });
});

describe('Team of the Week', () => {
    it('picks the five best-rated players once the week is over, once, without changing ratings', async () => {
        const { default: Match } = await import('../models/Match.js');
        const { default: PeerRating } = await import('../models/PeerRating.js');
        const { default: Player } = await import('../models/Player.js');
        const { publishTeamsOfWeek } = await import('../services/teamOfWeekService.js');
        const { weekOf } = await import('../services/ratingService.js');
        const saturday = new Date(`${weekOf(new Date(Date.now() - 7 * DAY))}T10:00:00Z`);
        const teamA = ['omar', 'seif', 'ali', 'tarek'].map(id);
        const teamB = ['ziad', 'karim', 'hany', 'boss'].map(id);
        const match = await Match.create(completed({ kickoff: new Date(+saturday + DAY), teamA, teamB, score: { a: 3, b: 2 } }));
        // The higher in this list, the better teammates rated them.
        const order = ['karim', 'ali', 'hany', 'omar', 'ziad', 'seif', 'tarek', 'boss'];
        const rate = (key) => ({ pace: order.indexOf(key) < 3 ? 4 : order.indexOf(key) < 6 ? 3 : 2, attack: 3 });
        await PeerRating.insertMany(order.map((key, i) => ({ match: match._id, rater: id(order[(i + 1) % order.length]), ratee: id(key), scores: rate(key), playAgain: true })));
        const before = (await Player.find().select('overall').lean()).map(p => p.overall);

        expect(await publishTeamsOfWeek()).toBe(1);
        expect(await publishTeamsOfWeek()).toBe(0);
        const { body } = await request(app).get('/api/polls').set(auth('ali'));
        const team = body.find(p => p.type === 'team');
        expect(team).toMatchObject({ auto: true, isActive: false, picks: 5 });
        expect(team.winnerIds.slice(0, 3).sort()).toEqual(['karim', 'ali', 'hany'].map(id).sort());
        expect(team.winnerIds).toHaveLength(5);
        expect((await request(app).post(`/api/polls/${team._id}/vote`).set(auth('ali')).send({ playerIds: [id('ali')] })).status).toBe(400);
        expect((await Player.find().select('overall').lean()).map(p => p.overall)).toEqual(before);
    });

    it('waits for the week to end and its rating rounds to close', async () => {
        const { default: Match } = await import('../models/Match.js');
        const { publishTeamsOfWeek } = await import('../services/teamOfWeekService.js');
        await Match.create(completed({ kickoff: new Date(Date.now() - HOUR), teamA: [id('omar')], teamB: [id('seif')], score: { a: 1, b: 0 } }));
        expect(await publishTeamsOfWeek()).toBe(0);
    });
});

describe('Best duo', () => {
    it('is the pair with the best win rate after five matches together', async () => {
        const { bestDuo } = await import('../services/leadersService.js');
        const m = (a, b, score) => ({ teamA: a, teamB: b, score, attendance: [] });
        const matches = [
            ...Array.from({ length: 5 }, () => m(['x', 'y'], ['z', 'w'], { a: 2, b: 1 })),
            m(['x', 'q'], ['y', 'z'], { a: 0, b: 1 }),
            ...Array.from({ length: 4 }, () => m(['z', 'w'], ['x'], { a: 3, b: 0 }))
        ];
        expect(bestDuo(matches)).toEqual({ players: ['x', 'y'], together: 5, wins: 5 });
        // z and w won 4 of 9 together; four matches together alone aren't enough to count.
        expect(bestDuo(matches.slice(6))).toBeNull();
    });
});

describe('Weekly summary', () => {
    it('describes last week in detail, for the organizer only', async () => {
        const { default: Match } = await import('../models/Match.js');
        const { weekOf } = await import('../services/ratingService.js');
        const { summaryText } = await import('../services/summaryService.js');
        // This week, so everyone who signed up for the test counts as a member already.
        const kickoff = new Date(Date.now() - 2 * HOUR);
        const week = weekOf(kickoff);
        await Match.create(completed({
            place: 'Summary Park', kickoff, teamA: [id('omar'), id('seif')], teamB: [id('ali')], score: { a: 4, b: 2 },
            attendance: [{ player: id('seif'), state: 'late', minutesLate: 12 }], lateDrops: [{ player: id('tarek'), at: new Date() }],
            ratingAssignments: [{ rater: id('omar'), ratees: [id('ali')], done: true }, { rater: id('ali'), ratees: [id('omar')], done: false }]
        }));
        expect((await request(app).get(`/api/organizer/summary?week=${week}`).set(auth('omar'))).status).toBe(403);
        const { body, status } = await request(app).get(`/api/organizer/summary?week=${week}`).set(auth('boss'));
        expect(status).toBe(200);
        const park = body.matches.find(m => m.place === 'Summary Park');
        expect(park).toMatchObject({ score: { a: 4, b: 2 }, players: 3 });
        expect(body.attendance.find(a => a.name === 'omar').matches).toBeGreaterThan(0);
        expect(body.missed.map(m => m.name)).toContain('hany');
        expect(body.late).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'seif', minutes: 12 })]));
        expect(body.lateDrops.map(d => d.name)).toContain('tarek');
        expect(body.ratingRounds.find(r => r.place === 'Summary Park')).toMatchObject({ done: 1, total: 2 });
        const text = summaryText(body);
        for (const part of ['— Matches —', 'Summary Park: 4-2, 3 players', "Didn't play:", 'Late: ', 'seif (12 min', '1 of 2 rated', '— Coming up —']) expect(text).toContain(part);
        expect(JSON.stringify(body)).not.toMatch(/rater|ratee/);
    });

    it('is sent once a week, from Saturday 9 am', async () => {
        const { sendWeeklySummary } = await import('../services/summaryService.js');
        const { weekOf } = await import('../services/ratingService.js');
        const saturday = new Date(`${weekOf(new Date())}T05:00:00Z`); // 7 am in Cairo
        expect(await sendWeeklySummary(saturday)).toBe(false);
        const later = new Date(+saturday + 4 * HOUR);
        expect(await sendWeeklySummary(later)).toBe(true);
        expect(await sendWeeklySummary(later)).toBe(false);
    });
});

describe('My progress and streaks', () => {
    it('shows only my own progress, with streaks, awards and my best partner', async () => {
        const { recomputeStandings } = await import('../services/standingsService.js');
        await recomputeStandings();
        const { body, status } = await request(app).get('/api/me/progress').set(auth('omar'));
        expect(status).toBe(200);
        expect(body.level).toBeGreaterThanOrEqual(1);
        expect(body.season.played).toBeGreaterThan(0);
        expect(body.streaks).toEqual(expect.objectContaining({ attendance: expect.any(Number), unbeaten: expect.any(Number) }));
        expect(body.partner.player.name).toBeTruthy();
        expect(JSON.stringify(body)).not.toMatch(/"overall"|"attrs"|"to":/);
    });

    it('gives a streak badge from three in a row', async () => {
        const { badgesFor } = await import('../services/views.js');
        expect(badgesFor({ streaks: { attendance: 3, unbeaten: 2 } })).toEqual(['streak']);
        expect(badgesFor({ streaks: { attendance: 1, unbeaten: 4 } })).toEqual(['unbeaten']);
    });
});

describe('Organizer page in tabs', () => {
    it('sends each tab only its own part, members most recently active first', async () => {
        const { default: User } = await import('../models/User.js');
        await User.updateOne({ email: 'hany@test.dev' }, { $set: { lastActiveAt: new Date(Date.now() + 60000) } });
        const get = (part) => request(app).get(`/api/organizer/overview?part=${part}`).set(auth('boss'));
        const players = (await get('players')).body;
        expect(players.members[0].name).toBe('hany');
        expect(players.replies).toBeUndefined();
        expect(players.feedback).toBeUndefined();
        expect(Object.keys((await get('today')).body).sort()).toEqual(['counts', 'names', 'replies']);
        expect(Object.keys((await get('inbox')).body).sort()).toEqual(['counts', 'disputes', 'feedback', 'names']);
        expect(Object.keys((await get('group')).body).sort()).toEqual(['counts', 'names', 'settings', 'stats']);
        expect((await get('nope')).status).toBe(400);
        expect((await request(app).get('/api/organizer/overview?part=today').set(auth('omar'))).status).toBe(403);
    });
});
