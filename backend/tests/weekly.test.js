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

describe('Weekly and monthly awards', () => {
    const rateAll = async (match, order) => {
        const { default: PeerRating } = await import('../models/PeerRating.js');
        // The higher in the list, the better teammates rated them.
        const rate = (key) => ({ pace: order.indexOf(key) < 3 ? 4 : order.indexOf(key) < 6 ? 3 : 2, attack: 3 });
        await PeerRating.insertMany(order.map((key, i) => ({ match: match._id, rater: id(order[(i + 1) % order.length]), ratee: id(key), scores: rate(key), playAgain: true })));
    };
    const teamA = ['omar', 'seif', 'ali', 'tarek'];
    const teamB = ['ziad', 'karim', 'hany', 'boss'];
    const order = ['karim', 'ali', 'hany', 'omar', 'ziad', 'seif', 'tarek', 'boss'];

    it('on Friday: the Team of the Week is final and a 24-hour Player of the Week vote opens, once', async () => {
        const { default: Match } = await import('../models/Match.js');
        const { default: Player } = await import('../models/Player.js');
        const { runAwards, weekFinalAt } = await import('../services/awardsService.js');
        const { weekOf } = await import('../services/ratingService.js');
        const week = weekOf(new Date(Date.now() - 7 * DAY));
        // Only this test's match in that week (earlier tests may have left some there).
        const { weekRange } = await import('../services/summaryService.js');
        const { start, end } = weekRange(week);
        await Match.deleteMany({ kickoff: { $gte: start, $lt: end } });
        const match = await Match.create(completed({ kickoff: new Date(`${week}T16:00:00Z`), teamA: teamA.map(id), teamB: teamB.map(id), score: { a: 3, b: 2 } }));
        await rateAll(match, order);
        const before = (await Player.find().select('overall').lean()).map(p => p.overall);

        // Thursday: nothing yet. Friday 9 am: the team and the vote.
        expect(await runAwards(new Date(+weekFinalAt(week) - HOUR))).toBe(0);
        const friday = new Date(+weekFinalAt(week) + HOUR);
        expect(await runAwards(friday)).toBe(1);
        expect(await runAwards(friday)).toBe(0);
        const { default: Poll } = await import('../models/Poll.js');
        const team = await Poll.findOne({ type: 'team', week });
        expect(team.winners.slice(0, 3).map(String).sort()).toEqual(['karim', 'ali', 'hany'].map(id).sort());
        const vote = await Poll.findOne({ type: 'weekly', week });
        expect(vote.isActive).toBe(true);
        expect(+vote.closesAt - +friday).toBe(24 * HOUR);
        expect(vote.candidates).toHaveLength(5);
        expect((await request(app).post(`/api/polls/${team._id}/vote`).set(auth('ali')).send({ playerIds: [id('ali')] })).status).toBe(400);
        expect((await request(app).post(`/api/polls/${vote._id}/vote`).set(auth('ali')).send({ playerId: id('karim') })).status).toBe(200);
        // 24 hours later the vote closes by itself and Karim is crowned.
        expect(await runAwards(new Date(+vote.closesAt + 1000))).toBe(1);
        expect(String((await Poll.findById(vote._id)).winner)).toBe(id('karim'));
        expect((await Player.find().select('overall').lean()).map(p => p.overall)).toEqual(before);
    });

    it('shows results for 24 hours, then only in History', async () => {
        const { default: Poll } = await import('../models/Poll.js');
        const { shownNow, inHistory } = await import('../services/awardsService.js');
        const team = await Poll.findOne({ type: 'team' });
        const day = 24 * HOUR;
        expect(await Poll.exists({ _id: team._id, ...shownNow(new Date(+team.closedAt + day - 1000)) })).toBeTruthy();
        expect(await Poll.exists({ _id: team._id, ...shownNow(new Date(+team.closedAt + day + 1000)) })).toBeNull();
        expect(await Poll.exists({ _id: team._id, ...inHistory(new Date(+team.closedAt + day + 1000)) })).toBeTruthy();
        const { body, status } = await request(app).get('/api/polls/history').set(auth('seif'));
        expect(status).toBe(200);
        expect(body).toMatchObject({ page: 1 });
    });

    it('finishes the week early when its last match is cancelled', async () => {
        const { default: Match } = await import('../models/Match.js');
        const { default: Poll } = await import('../models/Poll.js');
        const { weekOf } = await import('../services/ratingService.js');
        const week = weekOf(new Date());
        const played = await Match.create(completed({ kickoff: new Date(Date.now() - 60000), teamA: teamA.map(id), teamB: teamB.map(id), score: { a: 1, b: 1 } }));
        await rateAll(played, order);
        const next = await Match.create({ createdBy: new mongoose.Types.ObjectId(), place: 'Rain Park', kickoff: new Date(Date.now() + 30 * 60000) });
        expect(weekOf(next.kickoff)).toBe(week);
        expect(await Poll.exists({ type: 'weekly', week })).toBeNull();
        expect((await request(app).put(`/api/matches/${next._id}`).set(auth('boss')).send({ cancelled: true })).status).toBe(200);
        for (let i = 0; i < 50 && !(await Poll.exists({ type: 'weekly', week })); i++) await new Promise(r => setTimeout(r, 100));
        expect(await Poll.exists({ type: 'team', week })).toBeTruthy();
        expect(await Poll.exists({ type: 'weekly', week, isActive: true })).toBeTruthy();
        // The live view shows this week's team.
        const live = (await request(app).get('/api/polls/live').set(auth('seif'))).body;
        expect(live.week).toMatchObject({ week, final: true });
        expect(live.week.team).toHaveLength(5);
        expect(live.month.minMatches).toBe(6);
    });

    it('needs 6 matches in the month for the monthly awards, which are final on the 1st at 9 am', async () => {
        const { rankPlayers, monthRange } = await import('../services/awardsService.js');
        const m = (i) => ({ teamA: ['a', 'b'], teamB: i < 6 ? ['c'] : [], score: { a: 1, b: 0 }, attendance: [] });
        const matches = Array.from({ length: 6 }, (_, i) => m(i));
        const ratings = ['a', 'b', 'c'].map(r => ({ ratee: r, scores: { pace: 4 } }));
        expect(rankPlayers(matches.slice(0, 5), ratings, { minMatches: 6 })).toEqual([]);
        expect(rankPlayers(matches, ratings, { minMatches: 6 }).map(r => r.playerId).sort()).toEqual(['a', 'b', 'c']);
        // 1 January 9 am in Cairo is 7 am UTC.
        expect(monthRange('2026-12').finalAt.toISOString()).toBe('2027-01-01T07:00:00.000Z');
    });

    it('puts a player who played more ahead of a slightly better one-match player', async () => {
        const { rankPlayers } = await import('../services/awardsService.js');
        const m = (a) => ({ teamA: a, teamB: ['z'], score: { a: 1, b: 0 }, attendance: [] });
        // "once": 1 match, rated above average; "often": 3 matches, above twice and average once.
        const matches = [m(['once', 'often']), m(['often']), m(['often'])];
        const r = (ratee, pace) => ({ ratee, scores: { pace } });
        const ratings = [r('once', 4), r('often', 4), r('often', 4), r('often', 3), r('z', 2), r('z', 2)];
        const ranked = rankPlayers(matches, ratings);
        expect(ranked.map(x => x.playerId)).toEqual(['often', 'z', 'once']);
        // The plain average is still what people see.
        expect(ranked[2].score).toBeGreaterThan(ranked[0].score);
    });

    it('puts everyone who played 2+ of the week matches before anyone who played once', async () => {
        const { rankPlayers } = await import('../services/awardsService.js');
        const m = (a) => ({ teamA: a, teamB: ['z'], score: { a: 1, b: 0 }, attendance: [] });
        const matches = [m(['star', 'twice']), m(['twice'])];
        const r = (ratee, pace) => ({ ratee, scores: { pace } });
        // "star" played once and was rated top on everything; "twice" and "z" were rated low.
        const ranked = rankPlayers(matches, [r('star', 5), r('twice', 1), r('twice', 2), r('z', 1)]);
        expect(ranked.map(x => x.playerId).sort()).toEqual(['star', 'twice', 'z']);
        expect(ranked.at(-1).playerId).toBe('star');
        // A week with one match: everyone counts the same.
        expect(rankPlayers([m(['star'])], [r('star', 5), r('z', 1)])[0].playerId).toBe('star');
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
        // (Everyone in this test group played this week, so nobody is listed as missing.)
        expect(Array.isArray(body.missed)).toBe(true);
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
        // The partner's card carries today's rating; the player's own history stays as levels only.
        expect(JSON.stringify(body)).not.toMatch(/"to":|"selfRating"/);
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

describe('Award dates, reasons and the old Team of the Week votes', () => {
    it('gives every award its dates, and the organizer (only) why each player made the team', async () => {
        const { default: Poll } = await import('../models/Poll.js');
        const team = await Poll.findOne({ type: 'team', auto: true });
        const get = async (key) => {
            const { body } = await request(app).get('/api/polls/history').set(auth(key));
            const now = (await request(app).get('/api/polls').set(auth(key))).body;
            return [...body.items, ...now].find(p => p._id === String(team._id));
        };
        const boss = await get('boss');
        expect(new Date(boss.period.start).getUTCDay()).toBe(5); // Saturday 00:00 in Cairo is Friday evening UTC
        expect(boss.period.kind).toBe('week');
        const why = boss.why[team.winners[0]];
        expect(why).toEqual(expect.objectContaining({ skills: expect.any(Array), played: expect.any(Number), wins: expect.any(Number) }));
        expect(why.skills.length).toBeGreaterThan(0);
        expect((await get('ali')).why).toBeUndefined();
    });

    it('deletes old Team of the Week results that people voted for, and keeps the app-picked ones', async () => {
        const { default: Poll } = await import('../models/Poll.js');
        const { removeOldTeamVotes } = await import('../services/awardsService.js');
        await Poll.create({ createdBy: new mongoose.Types.ObjectId(), title: 'Team of the Week', type: 'team', isActive: false, closedAt: new Date() });
        const kept = await Poll.countDocuments({ type: 'team', auto: true });
        expect(await removeOldTeamVotes()).toBe(1);
        expect(await Poll.countDocuments({ type: 'team' })).toBe(kept);
        expect(await Poll.countDocuments({ type: 'weekly' })).toBeGreaterThan(0);
    });
});
