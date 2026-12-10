import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { BAR_LEARNING_RATE, BAR_MAX, BAR_MIN, LEARNING_RATE, answerValue, computeRatings, learnSkills, raterBiases, startSkills } from '../services/ratingService.js';
import { rankPlayers } from '../services/awardsService.js';

const all = (n) => ({ pace: n, attack: n, passing: n, defence: n, physical: n, goalkeeping: n });

describe('Bar votes, the maths', () => {
    it('reads a vote on either scale', () => {
        expect(answerValue({ levels: { pace: 72 } }, 'pace')).toBe(72);
        expect(answerValue({ scores: { pace: 4 } }, 'pace')).toBe(77); // an old "above"
        expect(answerValue({ scores: { pace: 2 } }, 'pace')).toBe(53);
        expect(answerValue({ levels: { pace: 72 } }, 'attack')).toBeNull();
        expect(answerValue({}, 'pace')).toBeNull();
    });

    it('keeps every skill between 25 and 95', () => {
        const rated = computeRatings({ skills: { ...all(120), goalkeeping: 3 } });
        expect(Math.max(...Object.values(rated.attrs))).toBe(BAR_MAX);
        expect(Math.min(...Object.values(rated.attrs))).toBe(BAR_MIN);
    });

    it('moves a skill towards where the bars were put, faster than the old three answers', () => {
        const start = { ...startSkills(), pace: 60 };
        const bars = learnSkills(start, [{ rater: 'a', levels: all(80) }, { rater: 'b', levels: all(80) }]);
        expect(bars.pace).toBeCloseTo(60 + BAR_LEARNING_RATE * 20, 5);
        const old = learnSkills(start, [{ rater: 'a', scores: all(4) }, { rater: 'b', scores: all(4) }]);
        expect(old.pace).toBeCloseTo(60 + LEARNING_RATE * (77 - 60), 5);
        expect(bars.pace - 60).toBeGreaterThan(0);
        // A skill nobody moved stays where it was.
        expect(learnSkills(start, [{ rater: 'a', levels: { pace: 80 } }]).attack).toBe(start.attack);
    });

    it('takes half of a voter\'s habit of pushing everyone up off their votes', () => {
        const start = { ...startSkills(), pace: 60 };
        const habit = learnSkills(start, [{ rater: 'a', levels: all(80) }], () => 1, () => 10);
        expect(habit.pace).toBeCloseTo(60 + BAR_LEARNING_RATE * (75 - 60), 5);
        const none = learnSkills(start, [{ rater: 'a', levels: all(80) }], () => 1, () => 0);
        expect(habit.pace).toBeLessThan(none.pace);
    });

    it('finds a voter\'s habit only once they have enough votes', () => {
        const vote = (rater, up) => ({ rater, levels: all(60 + up), from: all(60) });
        const few = raterBiases([vote('a', 8), vote('a', 8)]);
        expect(few('a')).toBe(0); // 12 answers: too early to tell
        const many = raterBiases(Array.from({ length: 5 }, () => vote('a', 8)).concat(Array.from({ length: 5 }, () => vote('b', -6))));
        expect(many('a')).toBe(8);
        expect(many('b')).toBe(-6);
        expect(many('nobody')).toBe(0);
    });

    it('puts a stronger player above a weaker one after a few matches, and keeps both in range', () => {
        // Honest voters: each match they move every bar about a third of the way from where it stands to the truth.
        const truth = { strong: 88, weak: 38 };
        let skills = { strong: all(60), weak: all(60) };
        for (let match = 0; match < 8; match++) {
            for (const who of ['strong', 'weak']) {
                const placed = Math.round(skills[who].pace + (truth[who] - skills[who].pace) * 0.4);
                skills[who] = learnSkills(skills[who], ['a', 'b', 'c', 'd'].map(rater => ({ rater, levels: all(placed), from: all(Math.round(skills[who].pace)) })));
            }
        }
        expect(skills.strong.pace).toBeGreaterThan(75);
        expect(skills.weak.pace).toBeLessThan(45);
        for (const s of Object.values(skills)) for (const v of Object.values(s)) { expect(v).toBeGreaterThanOrEqual(BAR_MIN); expect(v).toBeLessThanOrEqual(BAR_MAX); }
    });

    it('scores a week as the plain average of its matches', () => {
        const m = (id) => ({ _id: id, teamA: ['spiky', 'steady', 'x'], teamB: ['y'], ratingsFinalized: false, stats: [] });
        const matches = [m('1'), m('2'), m('3')];
        const r = (ratee, match, n) => ({ ratee, match, levels: all(n) });
        const ranked = rankPlayers(matches, [
            r('spiky', '1', 90), r('spiky', '2', 30), r('spiky', '3', 30),
            r('steady', '1', 60), r('steady', '2', 60), r('steady', '3', 60),
            r('x', '1', 50), r('y', '1', 50)
        ]);
        const score = (id) => ranked.find(x => x.playerId === id).score;
        expect(score('spiky')).toBeCloseTo(50, 5);
        expect(score('steady')).toBeCloseTo(60, 5);
        // Matches count equally however many people voted in them.
        const uneven = rankPlayers(matches, [r('spiky', '1', 90), r('spiky', '1', 90), r('spiky', '1', 90), r('spiky', '2', 30)]);
        expect(uneven.find(x => x.playerId === 'spiky').score).toBeCloseTo(60, 5);
    });
});

describe('Bar votes, through the app', () => {
    let mongoServer, app, inviteCode, Match, PeerRating, Player, match;
    const people = {};
    const auth = (key) => ({ Authorization: `Bearer ${people[key].token}` });
    const SELF = all(70);
    const signUp = async (key, extra = {}) => {
        const res = await request(app).post('/api/auth/register').send({
            email: `${key}@test.dev`, password: 'secret123', name: key, phone: '+20 100 000 0000', position: 'MID', selfRating: SELF, consent: true, inviteCode, ...extra
        });
        expect(res.status).toBe(201);
        people[key] = { token: res.body.accessToken, playerId: res.body.player._id };
    };
    const id = (k) => people[k].playerId;
    const bars = (n) => all(n);
    const submit = (key, ratings, mvp = null) => request(app).post(`/api/matches/${match._id}/ratings`).set(auth(key)).send({ ratings, mvp });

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
        for (const key of ['omar', 'seif', 'ali']) await signUp(key);
        const boss = await mongoose.model('User').findOne({ email: 'boss@test.dev' });
        match = await Match.create({
            createdBy: boss._id, place: 'Pitch', kickoff: new Date(Date.now() - 86400000), status: 'completed',
            teamA: [id('omar'), id('seif')], teamB: [id('ali'), id('boss')], score: { a: 1, b: 0 }, ratingsFinalized: false,
            ratingsClosesAt: new Date(Date.now() + 86400000),
            ratingAssignments: [{ rater: id('omar'), ratees: [id('seif'), id('ali')], done: false }]
        });
    }, 120000);

    afterAll(async () => {
        await mongoose.disconnect();
        await mongoServer?.stop();
    });

    it('gives the voter where each bar starts and the best player of each skill', async () => {
        const task = (await request(app).get(`/api/matches/${match._id}/rating-task`).set(auth('omar'))).body;
        expect(Object.keys(task.starts).sort()).toEqual([id('ali'), id('seif')].sort());
        for (const v of Object.values(task.starts[id('seif')])) { expect(v).toBeGreaterThanOrEqual(25); expect(v).toBeLessThanOrEqual(95); }
        expect(Object.keys(task.benchmarks).sort()).toEqual(['attack', 'defence', 'goalkeeping', 'pace', 'passing', 'physical']);
        expect(task.benchmarks.pace).toMatchObject({ auto: true });
        expect(task.benchmarks.pace.player.name).toBeTruthy();
    });

    it('lets only the organizer set the best player of a skill, within 25 to 95', async () => {
        expect((await request(app).put('/api/organizer/benchmarks').set(auth('omar')).send({ pace: { player: id('ali'), value: 90 } })).status).toBe(403);
        expect((await request(app).put('/api/organizer/benchmarks').set(auth('boss')).send({ pace: { player: id('ali'), value: 99 } })).status).toBe(400);
        expect((await request(app).put('/api/organizer/benchmarks').set(auth('boss')).send({ pace: { player: id('ali'), value: 10 } })).status).toBe(400);
        expect((await request(app).put('/api/organizer/benchmarks').set(auth('boss')).send({})).status).toBe(400);
        const set = await request(app).put('/api/organizer/benchmarks').set(auth('boss')).send({ pace: { player: id('ali'), value: 92 } });
        expect(set.status).toBe(200);
        expect(set.body.pace).toMatchObject({ value: 92, auto: false, player: { name: 'ali' } });
        // Voters then see him as the marker for pace.
        const task = (await request(app).get(`/api/matches/${match._id}/rating-task`).set(auth('omar'))).body;
        expect(task.benchmarks.pace).toMatchObject({ value: 92, player: { name: 'ali' } });
    });

    it('checks every bar: whole numbers 25-95, all six skills', async () => {
        const good = (n) => ({ levels: bars(n), playAgain: true });
        const bad = async (levels) => (await submit('omar', [{ ratee: id('seif'), levels, playAgain: true }, { ratee: id('ali'), ...good(60) }])).status;
        expect(await bad({ ...bars(60), pace: 24 })).toBe(400);
        expect(await bad({ ...bars(60), pace: 96 })).toBe(400);
        expect(await bad({ ...bars(60), pace: 50.5 })).toBe(400);
        const missing = bars(60); delete missing.defence;
        expect(await bad(missing)).toBe(400);
        expect((await submit('seif', [{ ratee: id('ali'), ...good(60) }])).status).toBe(403); // nothing to rate
    });

    it('stores a bar vote with where the bar stood, and counts it once', async () => {
        const res = await submit('omar', [
            { ratee: id('seif'), levels: bars(80), playAgain: true },
            { ratee: id('ali'), levels: { ...bars(40), pace: 25 }, playAgain: false }
        ]);
        expect(res.status).toBe(200);
        const saved = await PeerRating.findOne({ match: match._id, ratee: id('ali') }).lean();
        expect(saved.levels).toMatchObject({ pace: 25, attack: 40 });
        expect(saved.from.pace).toBeGreaterThanOrEqual(25);
        expect(saved.scores?.pace).toBeUndefined();
        // Everyone voted, so the round closed and the ratings were recalculated: a second try is refused.
        expect((await submit('omar', [{ ratee: id('seif'), levels: bars(80), playAgain: true }, { ratee: id('ali'), levels: bars(40), playAgain: true }])).status).toBe(400);
        // Seif is now above Ali.
        const seif = await Player.findById(id('seif')).lean();
        const ali = await Player.findById(id('ali')).lean();
        expect(seif.attrs.pace).toBeGreaterThan(ali.attrs.pace);
    });

    it('shows the organizer where each bar started and ended, by name', async () => {
        const detail = (await request(app).get(`/api/organizer/ratings/matches/${match._id}`).set(auth('boss'))).body;
        const vote = detail.raters[0].votes.find(v => v.ratee.name === 'ali');
        expect(vote.levels.pace).toBe(25);
        expect(vote.from.pace).toBeGreaterThanOrEqual(25);
        expect((await request(app).get(`/api/organizer/ratings/matches/${match._id}`).set(auth('omar'))).status).toBe(403);
    });
});
