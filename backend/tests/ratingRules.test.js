import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { computeRatings, styleOf, levelOf, weekOf, LEVEL_OVERALL } from '../services/ratingService.js';

/** One move per match, equal skills, locked self-rating, organizer levels, hidden numbers, nicknames, report. */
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
    for (const key of ['omar', 'seif', 'ali']) await signUp(key);
}, 120000);

afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer?.stop();
});

describe('Same six skills for everyone', () => {
    it('counts all six equally whatever the position', () => {
        const skills = { pace: 90, attack: 60, passing: 60, defence: 60, physical: 60, goalkeeping: 90 };
        expect(computeRatings({ skills }).overall).toBe(70);
        expect(computeRatings({ skills }).attrs.goalkeeping).toBe(90);
    });

    it('picks a character from the strongest skill, using the position only to break ties', () => {
        const flat = { pace: 60, attack: 60, passing: 60, defence: 60, physical: 60, goalkeeping: 60 };
        expect(styleOf({ ...flat, pace: 70 }, 'DEF')).toBe('rocket');
        expect(styleOf({ ...flat, goalkeeping: 75 }, 'FWD')).toBe('keeper');
        expect(styleOf(flat, 'GK')).toBe('keeper');
        expect(styleOf(flat, 'DEF')).toBe('wall');
        expect(styleOf(flat, 'MID')).toBe('playmaker');
        expect(styleOf(flat, 'FWD')).toBe('finisher');
        expect(styleOf({ ...flat, physical: 61 }, 'MID')).toBe('engine');
    });

    it('lets someone who plays in goal keep the Keeper crest until 4 teammates rated them there', () => {
        const attrs = { pace: 70, attack: 60, passing: 60, defence: 60, physical: 60, goalkeeping: 50 };
        expect(styleOf(attrs, 'GK', { gkRaters: 3, attrs: { goalkeeping: 35 } })).toBe('keeper');
        expect(styleOf(attrs, 'GK', { gkRaters: 4, attrs: { goalkeeping: 80 } })).toBe('keeper'); // really rated best in goal
        expect(styleOf(attrs, 'GK', { gkRaters: 4, attrs: { goalkeeping: 65 } })).toBe('rocket');
        expect(styleOf(attrs, 'FWD', { gkRaters: 0 })).toBe('rocket');
    });

    it('turns numbers into levels 1-5 and back', () => {
        for (const [level, overall] of Object.entries(LEVEL_OVERALL)) expect(levelOf(overall)).toBe(Number(level));
        expect([levelOf(1), levelOf(99)]).toEqual([1, 5]);
    });
});

describe('A rating moves once per match', () => {
    it('stays within 3 points however many times the same match is recalculated', async () => {
        const { default: Match } = await import('../models/Match.js');
        const { default: Player } = await import('../models/Player.js');
        const { recomputeStandings } = await import('../services/standingsService.js');
        await Player.updateOne({ _id: people.omar.playerId }, { $set: { overall: 80 } });
        // Two matches in the same week (Saturday to Friday), two weeks ago, then one last week.
        const saturday = new Date(`${weekOf(new Date(Date.now() - 14 * 24 * HOUR))}T10:00:00Z`);
        const play = (hoursIn) => Match.create({ createdBy: new mongoose.Types.ObjectId(), place: 'Once', kickoff: new Date(+saturday + hoursIn * HOUR), status: 'completed', teamA: [people.omar.playerId], teamB: [people.seif.playerId], score: { a: 0, b: 1 } });
        const first = await play(1);
        const seen = [];
        for (let i = 0; i < 4; i++) { await recomputeStandings(); seen.push((await member('omar')).overall); }
        expect(seen).toEqual([77, 77, 77, 77]);

        // Saving a profile or someone joining doesn't move anyone either.
        expect((await request(app).put('/api/me').set(auth('seif')).send({ name: 'seif', phone: '+20 100 000 0001' })).status).toBe(200);
        await signUp('late');
        expect((await member('omar')).overall).toBe(77);

        // Another loss the same week can't take him lower: falls are limited per week.
        await play(30);
        await recomputeStandings();
        await recomputeStandings();
        expect((await member('omar')).overall).toBe(77);
        // The next week allows the next step.
        await play(8 * 24);
        await recomputeStandings();
        expect((await member('omar')).overall).toBe(74);
        expect(first).toBeTruthy();
    });

    it('keeps the report line of a match when the organizer sets a level afterwards', async () => {
        const url = `/api/organizer/players/${people.omar.playerId}`;
        const lines = async () => (await request(app).get(`${url}/report`).set(auth('boss'))).body.entries.filter(e => e.kind === 'match').map(e => [e.from, e.to]);
        const before = await lines();
        await request(app).put(`${url}/level`).set(auth('boss')).send({ level: 1 });
        const { recomputeStandings } = await import('../services/standingsService.js');
        await recomputeStandings();
        expect(await lines()).toEqual(before);
        await request(app).put(`${url}/level`).set(auth('boss')).send({ level: 4 });
        await request(app).put(`${url}/level`).set(auth('boss')).send({ level: null });
        expect((await lines()).map(l => l[0])).toEqual(before.map(l => l[0]));
        // Back to automatic, at the number the other tests expect.
        const { default: Player } = await import('../models/Player.js');
        await Player.updateOne({ _id: people.omar.playerId }, { $set: { overall: 74, 'ratingAnchor.base': 77 } });
        await recomputeStandings();
    });

    it('records why, for the organizer only, without naming who rated', async () => {
        const url = `/api/organizer/players/${people.omar.playerId}/report`;
        expect((await request(app).get(url).set(auth('omar'))).status).toBe(403);
        const { body, status } = await request(app).get(url).set(auth('boss'));
        expect(status).toBe(200);
        expect(body.player).toMatchObject({ name: 'omar', overall: 74 });
        // (The level changes made above are listed too; here the match lines matter.)
        const matches = body.entries.filter(e => e.kind === 'match');
        expect(matches[0]).toMatchObject({ from: 77, to: 74, place: 'Once', result: 'L', score: '0-1' });
        expect(matches[0].resultEffect).toBeLessThan(0);
        expect(matches[1]).toMatchObject({ from: 77, to: 77 });
        expect(matches[2]).toMatchObject({ from: 80, to: 77 });
        expect(JSON.stringify(body)).not.toMatch(/rater"|"ratee"|playAgain/);
    });

    it('shows players only their own level, at its best this year so it never drops', async () => {
        // Omar was at 80 (level 5) earlier this year; now he's at 66 (level 3).
        const { default: Player } = await import('../models/Player.js');
        await Player.updateOne({ _id: people.omar.playerId }, { $set: { overall: 66 } });
        const me = (await request(app).get('/api/me').set(auth('omar'))).body.player;
        expect(me.myLevel).toBe(5);
        expect(Math.ceil(me.myTier / 3)).toBe(5);
        expect(me.level).toBeUndefined();
        // The organizer sees today's level, not the never-dropping one.
        expect((await member('omar')).level).toBe(3);
        expect((await member('omar')).myLevel).toBeUndefined();
        expect((await member('omar')).myTier).toBeUndefined();
        expect((await member('omar')).tier).toBe(9); // 66: Core, top step
        // Teammates see no level at all.
        const seen = [(await request(app).get(`/api/players/${people.omar.playerId}`).set(auth('seif'))).body.player,
            ...(await request(app).get('/api/players').set(auth('seif'))).body];
        for (const p of seen) for (const field of ['level', 'myLevel', 'lockedLevel', 'tier', 'myTier']) expect(p[field]).toBeUndefined();
    });
});

describe('Self-rating and organizer levels', () => {
    it('no longer lets a player change their self-rating', async () => {
        const res = await request(app).put('/api/me').set(auth('ali')).send({ selfRating: { ...SELF, pace: 99 } });
        expect(res.status).toBe(403);
    });

    it('lets the organizer set a level that stays until released', async () => {
        const { recomputeStandings } = await import('../services/standingsService.js');
        const url = `/api/organizer/players/${people.ali.playerId}/level`;
        expect((await request(app).put(url).set(auth('omar')).send({ level: 5 })).status).toBe(403);
        expect((await request(app).put(url).set(auth('boss')).send({ level: 6 })).status).toBe(400);
        const set = await request(app).put(url).set(auth('boss')).send({ level: 5 });
        expect(set.body).toMatchObject({ level: 5, lockedLevel: 5, overall: LEVEL_OVERALL[5] });
        await recomputeStandings();
        expect((await member('ali')).overall).toBe(LEVEL_OVERALL[5]);

        const released = await request(app).put(url).set(auth('boss')).send({ level: null });
        expect(released.body.lockedLevel).toBeNull();
        const report = (await request(app).get(`/api/organizer/players/${people.ali.playerId}/report`).set(auth('boss'))).body;
        expect(report.entries.some(e => e.kind === 'level' && e.level === 5)).toBe(true);
    });

    it('resets the best-this-year crest when the organizer lowers a level', async () => {
        const url = `/api/organizer/players/${people.ali.playerId}/level`;
        await request(app).put(url).set(auth('boss')).send({ level: 5 });
        expect((await request(app).get('/api/me').set(auth('ali'))).body.player.myLevel).toBe(5);
        // Lowered to Core: the player now sees Core too, not the Legend he had for a while.
        await request(app).put(url).set(auth('boss')).send({ level: 3 });
        const me = (await request(app).get('/api/me').set(auth('ali'))).body.player;
        expect(me.myLevel).toBe(3);
        expect(me.myTier).toBe(8); // Core, middle step
        await request(app).put(url).set(auth('boss')).send({ level: null });
    });
});

describe('Players see characters, not numbers', () => {
    it('sends no ratings to members, in any list', async () => {
        const squad = (await request(app).get('/api/players').set(auth('seif'))).body;
        squad.forEach(noNumbers);
        expect(squad.every(p => p.style)).toBe(true);
        expect(squad.map(p => p.name)).toEqual([...squad.map(p => p.name)].sort((a, b) => a.localeCompare(b)));
        noNumbers((await request(app).get('/api/me').set(auth('seif'))).body.player);
        noNumbers((await request(app).get(`/api/players/${people.omar.playerId}`).set(auth('seif'))).body.player);
        const past = (await request(app).get('/api/matches?scope=past').set(auth('seif'))).body;
        Object.values(past.players).forEach(noNumbers);
        const leaders = (await request(app).get('/api/leaders?period=all').set(auth('seif'))).body;
        Object.values(leaders.players).forEach(noNumbers);
    });

    it('keeps the numbers for the organizer', async () => {
        const squad = (await request(app).get('/api/players').set(auth('boss'))).body;
        expect(squad.every(p => typeof p.overall === 'number' && p.attrs)).toBe(true);
    });

    it('hides performance numbers on votes from members', async () => {
        const poll = (await request(app).post('/api/polls/generate').set(auth('boss')).send({ type: 'weekly', force: true })).body;
        expect(poll._id).toBeTruthy();
        const mine = (await request(app).get('/api/polls').set(auth('seif'))).body[0];
        mine.candidates.forEach(c => { expect(c.avgRating).toBeUndefined(); expect(c.overall).toBeUndefined(); });
        const organizer = (await request(app).get('/api/polls').set(auth('boss'))).body[0];
        expect(typeof organizer.candidates[0].avgRating).toBe('number');
    });
});

describe('Private nicknames', () => {
    it('shows my nickname to me only, and keeps the real name for sharing', async () => {
        const set = await request(app).put(`/api/me/aliases/${people.omar.playerId}`).set(auth('seif')).send({ alias: 'Captain O' });
        expect(set.status).toBe(200);
        const mine = (await request(app).get('/api/players').set(auth('seif'))).body.find(p => p._id === people.omar.playerId);
        expect(mine).toMatchObject({ name: 'Captain O', realName: 'omar' });
        const other = (await request(app).get('/api/players').set(auth('ali'))).body.find(p => p._id === people.omar.playerId);
        expect(other.name).toBe('omar');
        expect(other.realName).toBeUndefined();
        expect((await request(app).get('/api/me').set(auth('seif'))).body.aliases).toEqual({ [people.omar.playerId]: 'Captain O' });
        await request(app).put(`/api/me/aliases/${people.omar.playerId}`).set(auth('seif')).send({ alias: '' });
        expect((await request(app).get('/api/players').set(auth('seif'))).body.find(p => p._id === people.omar.playerId).name).toBe('omar');
        expect((await request(app).put(`/api/me/aliases/${people.omar.playerId}`).set(auth('seif')).send({ alias: 'x'.repeat(41) })).status).toBe(400);
    });
});

describe('Match history and photos', () => {
    it('loads older matches page by page, without limit on how far back', async () => {
        const { default: Match } = await import('../models/Match.js');
        await Match.insertMany(Array.from({ length: 33 }, (_, i) => ({ createdBy: new mongoose.Types.ObjectId(), place: `Old ${i}`, kickoff: new Date(Date.now() - (100 + i) * HOUR), status: 'cancelled' })));
        const ids = new Set();
        let pages = 1;
        for (let page = 1; page <= pages; page++) {
            const { body } = await request(app).get(`/api/matches?scope=past&page=${page}`).set(auth('seif'));
            expect(body.page).toBe(page);
            expect(body.matches.length).toBeLessThanOrEqual(10);
            body.matches.forEach(m => ids.add(m._id));
            pages = body.pages;
        }
        // Past the end shows the last page.
        expect((await request(app).get('/api/matches?scope=past&page=999').set(auth('seif'))).body.page).toBe(pages);
        expect(ids.size).toBe(await Match.countDocuments({ $or: [{ status: { $in: ['completed', 'cancelled'] } }, { status: 'upcoming', kickoff: { $lte: new Date() } }] }));
        expect(pages).toBeGreaterThan(2);
    });

    it('gives every match of a month for the calendar, without player details', async () => {
        const from = new Date(Date.now() - 140 * HOUR).toISOString();
        const to = new Date(Date.now() - 110 * HOUR).toISOString();
        const get = (q) => request(app).get(`/api/matches/calendar?${q}`).set(auth('seif'));
        const { body, status } = await get(`from=${from}&to=${to}`);
        expect(status).toBe(200);
        expect(body.length).toBeGreaterThan(15);
        expect(Object.keys(body[0]).sort()).toEqual(['_id', 'capacity', 'confirmed', 'kickoff', 'myPlace', 'place', 'score', 'status']);
        expect((await get(`from=${to}&to=${from}`)).status).toBe(400);
        expect((await get('from=x&to=y')).status).toBe(400);
        expect((await request(app).get(`/api/matches/calendar?from=${from}&to=${to}`)).status).toBe(401);
    });

    it('copies Google account photos into our own photo storage', async () => {
        const { default: Player } = await import('../models/Player.js');
        const { importGooglePhotos } = await import('../services/photoService.js');
        await Player.updateOne({ _id: people.omar.playerId }, { $set: { avatarUrl: 'https://lh3.googleusercontent.com/a/photo=s96-c' } });
        const upload = async (url) => ({ secure_url: 'https://res.cloudinary.com/x/photo.webp', public_id: 'x/photo', from: url });
        expect(await importGooglePhotos(upload)).toBe(1);
        expect((await Player.findById(people.omar.playerId)).avatarUrl).toBe('https://res.cloudinary.com/x/photo.webp');
        expect(await importGooglePhotos(upload)).toBe(0);
    });

    it('writes match times on the 12-hour clock', async () => {
        const { formatKickoff } = await import('../services/matchService.js');
        process.env.TZ_DISPLAY = 'Africa/Cairo';
        expect(formatKickoff(new Date('2026-12-01T19:00:00Z'))).toMatch(/9:00\s?pm/i);
    });
});
