import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { computeRatings, levelOf, weekOf, LEVEL_OVERALL } from '../services/ratingService.js';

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

    it('turns numbers into levels 1-5 and back', () => {
        for (const [level, overall] of Object.entries(LEVEL_OVERALL)) expect(levelOf(overall)).toBe(Number(level));
        expect([levelOf(1), levelOf(99)]).toEqual([1, 5]);
    });
});

describe('Each match moves a rating only by its own effect', () => {
    const reportOf = async (key) => (await request(app).get(`/api/organizer/players/${people[key].playerId}/report`).set(auth('boss'))).body;
    const matchLines = async (key) => (await reportOf(key)).entries.filter(e => e.kind === 'match');

    it('gives the same rating however many times the same matches are recalculated', async () => {
        const { default: Match } = await import('../models/Match.js');
        const { recomputeStandings } = await import('../services/standingsService.js');
        // Two matches in the same week (Saturday to Friday), two weeks ago, then one last week.
        const saturday = new Date(`${weekOf(new Date(Date.now() - 14 * 24 * HOUR))}T10:00:00Z`);
        const play = (hoursIn) => Match.create({ createdBy: new mongoose.Types.ObjectId(), place: 'Once', kickoff: new Date(+saturday + hoursIn * HOUR), status: 'completed', teamA: [people.omar.playerId], teamB: [people.seif.playerId], score: { a: 0, b: 1 } });
        await play(1);
        const seen = [];
        for (let i = 0; i < 4; i++) { await recomputeStandings(); seen.push((await member('omar')).overall); }
        expect(new Set(seen).size).toBe(1);

        // Saving a profile or someone joining doesn't move anyone either.
        expect((await request(app).put('/api/me').set(auth('seif')).send({ name: 'seif', phone: '+20 100 000 0001' })).status).toBe(200);
        await signUp('late');
        expect((await member('omar')).overall).toBe(seen[0]);

        await play(30);
        await play(8 * 24);
        await recomputeStandings();
        const once = (await member('omar')).overall;
        await recomputeStandings();
        expect((await member('omar')).overall).toBe(once);
    });

    it('starts each match where the one before it ended, and never moves more than 3 points in one', async () => {
        const lines = await matchLines('omar');
        expect(lines).toHaveLength(3);
        for (const line of lines) expect(Math.abs(line.to - line.from)).toBeLessThanOrEqual(3);
        // Newest first: each match starts at what the previous one ended on.
        expect(lines[0].from).toBe(lines[1].to);
        expect(lines[1].from).toBe(lines[2].to);
    });

    it('keeps the report line of a match when the organizer sets a level afterwards', async () => {
        const url = `/api/organizer/players/${people.omar.playerId}`;
        const lines = async () => (await matchLines('omar')).map(e => [e.from, e.to]);
        const before = await lines();
        await request(app).put(`${url}/level`).set(auth('boss')).send({ level: 1 });
        const { recomputeStandings } = await import('../services/standingsService.js');
        await recomputeStandings();
        expect(await lines()).toEqual(before);
        await request(app).put(`${url}/level`).set(auth('boss')).send({ level: 4 });
        await request(app).put(`${url}/level`).set(auth('boss')).send({ level: null });
        expect(await lines()).toEqual(before);
        // Released: the rating carries on from the level the organizer chose.
        expect((await member('omar')).overall).toBe(LEVEL_OVERALL[4]);
    });

    it('itemizes everything that moved a match, for the organizer only, without naming who rated', async () => {
        const url = `/api/organizer/players/${people.omar.playerId}/report`;
        expect((await request(app).get(url).set(auth('omar'))).status).toBe(403);
        const { body, status } = await request(app).get(url).set(auth('boss'));
        expect(status).toBe(200);
        expect(body.player).toMatchObject({ name: 'omar', overall: LEVEL_OVERALL[4] });
        const matches = body.entries.filter(e => e.kind === 'match');
        expect(matches[0]).toMatchObject({ place: 'Once', result: 'L', score: '0-1', limited: false });
        expect(matches[0].resultEffect).toBeLessThan(0);
        for (const m of matches) {
            expect(Object.keys(m.effects).sort()).toEqual(['adjustment', 'attendance', 'result', 'skills']);
            // The parts add up to what the rating did (it is shown rounded to a whole point).
            const total = m.effects.result + m.effects.skills + m.effects.attendance + m.effects.adjustment;
            expect(Math.abs(m.to - m.from - total)).toBeLessThanOrEqual(1);
        }
        expect(JSON.stringify(body)).not.toMatch(/rater"|"ratee"|playAgain/);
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
});

describe('Players see ratings, in name order from the server', () => {
    it('sends ratings to members, but never self-ratings, levels or the parts', async () => {
        const squad = (await request(app).get('/api/players').set(auth('seif'))).body;
        for (const p of squad) {
            expect(typeof p.overall).toBe('number');
            for (const field of ['selfRating', 'peer', 'resultsSkill', 'level', 'lockedLevel', 'tier']) expect(p[field]).toBeUndefined();
        }
        expect(squad.map(p => p.name)).toEqual([...squad.map(p => p.name)].sort((a, b) => a.localeCompare(b)));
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
