import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { pickTeam, TEAM_SIZE } from '../services/teamOfWeekService.js';
import { weekOf } from '../services/ratingService.js';
import { weekRange } from '../services/summaryService.js';

const cand = (playerId, ratings, matches = ratings.length, goals = 0) => ({ playerId, ratings, matches, goals });

describe('Picking the Team of the Week', () => {
    it('takes the five highest averages of the rating after each match', () => {
        const team = pickTeam([
            cand('a', [70, 72]), cand('b', [75]), cand('c', [60, 90]), cand('d', [71]), cand('e', [69, 69, 69]), cand('f', [50]), cand('g', [80, 70])
        ]);
        expect(TEAM_SIZE).toBe(5);
        expect(team.map(t => t.playerId)).toEqual(['c', 'g', 'b', 'a', 'd']);
        expect(team.map(t => t.average)).toEqual([75, 75, 75, 71, 71]);
    });

    it('breaks ties by matches played, then goals, then a fixed order', () => {
        const team = pickTeam([cand('z', [70], 1, 5), cand('y', [70, 70], 2, 0), cand('x', [70], 1, 5), cand('w', [70], 1, 6)]);
        expect(team.map(t => t.playerId)).toEqual(['y', 'w', 'x', 'z']);
    });

    it('leaves out anyone with no rating yet, and is the same every time', () => {
        const input = [cand('a', []), cand('b', [60]), cand('c', [60])];
        expect(pickTeam(input).map(t => t.playerId)).toEqual(['b', 'c']);
        expect(pickTeam(input)).toEqual(pickTeam([...input].reverse()));
    });

    it('gives a smaller team when fewer than five played', () => {
        expect(pickTeam([cand('a', [60]), cand('b', [61])])).toHaveLength(2);
        expect(pickTeam([])).toEqual([]);
    });
});

let mongoServer, app, inviteCode, Match, Player, Poll, RatingHistory;
const people = {};
const DAY = 24 * 3600 * 1000;
const auth = (key) => ({ Authorization: `Bearer ${people[key].token}` });
const SELF = { pace: 70, attack: 70, passing: 70, defence: 70, physical: 70, goalkeeping: 70 };
const NAMES = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'];

const signUp = async (key, extra = {}) => {
    const res = await request(app).post('/api/auth/register').send({
        email: `${key}@test.dev`, password: 'secret123', name: key, phone: '+20 100 000 0000', position: 'MID',
        selfRating: SELF, consent: true, inviteCode, ...extra
    });
    expect(res.status).toBe(201);
    people[key] = { token: res.body.accessToken, playerId: res.body.player._id };
};
const ids = (keys) => keys.map(k => people[k].playerId);
const get = (key, query = '') => request(app).get(`/api/team-of-week${query}`).set(auth(key));

describe('Team of the Week, end to end', () => {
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
        ({ default: Player } = await import('../models/Player.js'));
        ({ default: Poll } = await import('../models/Poll.js'));
        ({ default: RatingHistory } = await import('../models/RatingHistory.js'));
        await signUp('boss', { inviteCode: undefined, setupCode: 'setup-code-1234' });
        inviteCode = (await request(app).get('/api/organizer/invite').set(auth('boss'))).body.inviteCode;
        for (const key of NAMES) await signUp(key);
        await signUp('bench'); // never plays

        const thisWeek = weekRange(weekOf(new Date())).start;
        const play = (kickoff, a, b, score, goals = []) => Match.create({
            createdBy: new mongoose.Types.ObjectId(), place: 'Pitch', kickoff, status: 'completed',
            teamA: ids(a), teamB: ids(b), score, stats: goals.map(([k, n]) => ({ player: people[k].playerId, goals: n }))
        });
        // This week: p1-p3 beat p4-p6 (p7 and the bench stay out).
        await play(new Date(+thisWeek + 3600 * 1000), ['p1', 'p2', 'p3'], ['p4', 'p5', 'p6'], { a: 5, b: 0 }, [['p1', 3], ['p2', 2]]);
        // Last week: p4-p6 beat p1-p3, then it's saved.
        await play(new Date(+thisWeek - 3 * DAY), ['p4', 'p5', 'p6'], ['p1', 'p2', 'p3'], { a: 4, b: 0 }, [['p4', 4]]);
        const { recomputeStandings } = await import('../services/standingsService.js');
        await recomputeStandings();
    }, 120000);

    afterAll(async () => {
        await mongoose.disconnect();
        await mongoServer?.stop();
    });

    it('shows this week live: the best five who played, with matches and goals but no ratings', async () => {
        const { status, body } = await get('p7');
        expect(status).toBe(200);
        expect(body).toMatchObject({ live: true, final: false, week: weekOf(new Date()) });
        expect(body.players).toHaveLength(5);
        const names = body.players.map(p => p.name);
        expect(names).not.toContain('p7');
        expect(names).not.toContain('bench');
        for (const n of names) expect(['p1', 'p2', 'p3', 'p4', 'p5', 'p6']).toContain(n);
        const p1 = body.players.find(p => p.name === 'p1');
        expect(p1.period).toEqual({ matches: 1, goals: 3 });
        for (const p of body.players) for (const field of ['overall', 'attrs', 'level', 'tier']) expect(p[field]).toBeUndefined();
    });

    it('ranks by the average of the rating after each match, straight from the rating history', async () => {
        const { body } = await get('p7');
        const week = weekRange(weekOf(new Date()));
        const matchIds = (await Match.find({ kickoff: { $gte: week.start, $lt: week.end } }).select('_id').lean()).map(m => m._id);
        const rows = await RatingHistory.find({ kind: 'match', match: { $in: matchIds } }).lean();
        const avg = (id) => { const r = rows.filter(x => String(x.player) === id).map(x => x.to); return r.reduce((a, b) => a + b, 0) / r.length; };
        const shown = body.players.map(p => avg(p._id));
        expect(shown).toEqual([...shown].sort((a, b) => b - a));
    });

    it('leaves out a player who hid their ratings, and hides the order from them too', async () => {
        await Player.updateOne({ _id: people.p1.playerId }, { $set: { ratingsHidden: true } });
        const { body } = await get('p7');
        expect(body.players.map(p => p.name)).not.toContain('p1');
        expect(body.players.map(p => p.name).sort()).toEqual(['p2', 'p3', 'p4', 'p5', 'p6']);
        const own = await get('p1');
        expect(own.body).toMatchObject({ hidden: true, players: [] });
        expect((await get('boss')).body.hidden).toBeUndefined();
        await Player.updateOne({ _id: people.p1.playerId }, { $set: { ratingsHidden: false } });
    });

    it('saves last week once, and shows it as final afterwards', async () => {
        const { saveFinishedWeek } = await import('../services/teamOfWeekService.js');
        const { lastWeek } = await import('../services/summaryService.js');
        const week = lastWeek();
        expect(await Poll.exists({ type: 'team', week })).toBeNull();
        expect(await saveFinishedWeek()).toBe(true);
        expect(await saveFinishedWeek()).toBe(false);
        expect(await Poll.countDocuments({ type: 'team', week })).toBe(1);

        const { status, body } = await get('p7', `?week=${week}`);
        expect(status).toBe(200);
        expect(body).toMatchObject({ live: false, final: true, week });
        // One match moves a rating very little, so everyone who played may be level: then more goals
        // ranks first (p4 scored 4), and the rest follow a fixed order.
        expect(body.players).toHaveLength(5);
        expect(body.players[0].name).toBe('p4');
        for (const p of body.players) expect(['p1', 'p2', 'p3', 'p4', 'p5', 'p6']).toContain(p.name);
        expect(body.players.find(p => p.name === 'p4').period).toEqual({ matches: 1, goals: 4 });
        expect(body.weeks).toContain(week);
        // The current week lists the saved weeks for the History tab.
        expect((await get('p7')).body.weeks).toContain(week);
    });

    it('does not save a week while a rating round is still open', async () => {
        const { saveFinishedWeek } = await import('../services/teamOfWeekService.js');
        const { lastWeek } = await import('../services/summaryService.js');
        const week = lastWeek();
        await Poll.deleteMany({ type: 'team', week });
        const match = await Match.findOne({ kickoff: { $gte: weekRange(week).start, $lt: weekRange(week).end } });
        await Match.updateOne({ _id: match._id }, { $set: { ratingsFinalized: false, ratingsClosesAt: new Date(Date.now() + DAY) } });
        expect(await saveFinishedWeek()).toBe(false);
        await Match.updateOne({ _id: match._id }, { $set: { ratingsClosesAt: new Date(Date.now() - DAY) } });
        expect(await saveFinishedWeek()).toBe(true);
    });

    it('refuses odd or future weeks, and needs sign-in', async () => {
        expect((await get('p7', '?week=soon')).status).toBe(400);
        expect((await get('p7', `?week=${weekOf(new Date(Date.now() + 21 * DAY))}`)).status).toBe(400);
        expect((await request(app).get('/api/team-of-week')).status).toBe(401);
    });

    it('is empty, not an error, for a week nobody played', async () => {
        const { body } = await get('p7', `?week=${weekOf(new Date(Date.now() - 60 * DAY))}`);
        expect(body.players).toEqual([]);
    });
});
