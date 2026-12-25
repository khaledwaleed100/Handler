import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';

/**
 * End-to-end: a whole match week through the real API, on an in-memory MongoDB.
 * Checks the happy path and, just as importantly, what each person must NOT see or do.
 */
let mongoServer;
let app;
const people = {}; // key → { token, playerId, email, agent }
// Our app adds this header to every call; the cookie-based ones (refresh, logout) refuse requests without it.
const APP = { 'X-Requested-With': 'handler' };
let inviteCode;
let matchId;

const PASSWORD = 'secret123';
const SELF = { pace: 70, attack: 70, passing: 70, defence: 70, physical: 70, goalkeeping: 40 };
const auth = (key) => ({ Authorization: `Bearer ${people[key].token}` });

const signUp = async (key, { position = 'MID', invite = inviteCode, selfRating = SELF, setupCode } = {}) => {
    const email = `${key}@test.dev`;
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/register').send({
        email, password: PASSWORD, name: key, phone: '+20 100 000 0000', position, selfRating,
        consent: true, inviteCode: invite, setupCode
    });
    if (res.status === 201) people[key] = { token: res.body.accessToken, playerId: res.body.player._id, email, agent };
    return res;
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
}, 120000);

afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer?.stop();
});

describe('Joining the group', () => {
    it('refuses the organizer email without the setup code (stops someone grabbing it)', async () => {
        const res = await signUp('boss', { invite: undefined, setupCode: 'guess' });
        expect(res.status).toBe(403);
    });

    it('lets the organizer email sign up with the setup code', async () => {
        const res = await signUp('boss', { invite: undefined, setupCode: 'setup-code-1234' });
        expect(res.status).toBe(201);
        expect(res.body.user.role).toBe('organizer');
    });

    it('refuses strangers without the invite link', async () => {
        const res = await signUp('stranger', { invite: 'wrong-code' });
        expect(res.status).toBe(403);
    });

    it('gives the organizer an invite link, and members can join with it', async () => {
        const res = await request(app).get('/api/organizer/overview').set(auth('boss'));
        inviteCode = res.body.settings.inviteCode;
        expect(inviteCode).toBeTruthy();
        expect((await request(app).get(`/api/auth/invite/${inviteCode}`)).body.valid).toBe(true);

        const positions = ['GK', 'DEF', 'DEF', 'MID', 'MID', 'FWD', 'FWD', 'GK', 'MID', 'FWD'];
        for (let i = 0; i < positions.length; i++) {
            expect((await signUp(`p${i}`, { position: positions[i] })).status).toBe(201);
        }
    });

    it('requires consent to share contact details', async () => {
        const res = await request(app).post('/api/auth/register').send({
            email: 'noconsent@test.dev', password: PASSWORD, name: 'No', phone: '+201000000000',
            position: 'MID', inviteCode, consent: false
        });
        expect(res.status).toBe(400);
    });

    it('rejects weak passwords and duplicate emails', async () => {
        expect((await request(app).post('/api/auth/register').send({
            email: 'weak@test.dev', password: 'short', name: 'W', phone: '+201000000000', position: 'MID', inviteCode, consent: true
        })).status).toBe(400);
        expect((await signUp('p0')).status).toBe(409);
    });
});

describe('Security basics', () => {
    it('blocks MongoDB operator injection in login', async () => {
        const res = await request(app).post('/api/auth/login').send({ email: { $gt: '' }, password: { $gt: '' } });
        expect(res.status).toBe(400);
    });

    it('gives the same answer for a wrong email and a wrong password', async () => {
        const a = await request(app).post('/api/auth/login').send({ email: 'nobody@test.dev', password: PASSWORD });
        const b = await request(app).post('/api/auth/login').send({ email: 'p1@test.dev', password: 'wrongpass1' });
        expect(a.status).toBe(401);
        expect(b.status).toBe(401);
        expect(a.body.message).toBe(b.body.message);
    });

    it('locks an account after 10 wrong passwords', async () => {
        for (let i = 0; i < 10; i++) {
            await request(app).post('/api/auth/login').set('X-Forwarded-For', `10.0.0.${i}`).send({ email: 'p6@test.dev', password: `wrong${i}pass` });
        }
        const locked = await request(app).post('/api/auth/login').set('X-Forwarded-For', '10.0.1.1').send({ email: 'p6@test.dev', password: PASSWORD });
        expect(locked.status).toBe(429);
    });

    it('keeps people signed in with the refresh cookie, and rotates it', async () => {
        const first = await people.p1.agent.post('/api/auth/refresh').set(APP);
        expect(first.status).toBe(200);
        expect(first.body.accessToken).toBeTruthy();
        const second = await people.p1.agent.post('/api/auth/refresh').set(APP);
        expect(second.status).toBe(200);
    });

    it('refuses cookie-based calls that don\'t come from our own app or site', async () => {
        const cookieOf = (res) => res.headers['set-cookie'].find(c => c.startsWith('refreshToken=')).split(';')[0];
        const login = await request(app).post('/api/auth/login').send({ email: people.p1.email, password: PASSWORD });
        const cookie = cookieOf(login);
        const attempt = (path, headers) => request(app).post(path).set('Cookie', cookie).set(headers);
        const forged = [
            {},                                                                          // a plain form or image request: no app header
            { ...APP, Origin: 'https://evil.example' },                                  // a page on another website
            { ...APP, 'Sec-Fetch-Site': 'cross-site' },                                  // the browser says it is cross-site
            { 'X-Requested-With': 'XMLHttpRequest' }                                     // some other header value
        ];
        for (const headers of forged) {
            expect((await attempt('/api/auth/refresh', headers)).status).toBe(403);
            expect((await attempt('/api/auth/logout', headers)).status).toBe(403);
        }
        // The forged calls changed nothing: the cookie still works for our own app.
        expect((await attempt('/api/auth/refresh', APP)).status).toBe(200);
        // Our own site, with or without the browser's extra hints, is fine.
        const own = { ...APP, 'Sec-Fetch-Site': 'same-origin', Origin: 'http://127.0.0.1' };
        const mine = cookieOf(await request(app).post('/api/auth/login').send({ email: people.p1.email, password: PASSWORD }));
        expect((await request(app).post('/api/auth/refresh').set('Cookie', mine).set(own).set('Host', '127.0.0.1')).status).toBe(200);
    });

    it('survives two refreshes at once (two tabs), but ends every session when an old token is replayed', async () => {
        const { default: User } = await import('../models/User.js');
        const cookieOf = (res) => res.headers['set-cookie'].find(c => c.startsWith('refreshToken=')).split(';')[0];
        const login = await request(app).post('/api/auth/login').send({ email: people.p2.email, password: PASSWORD });
        const cookie = cookieOf(login);
        const refresh = () => request(app).post('/api/auth/refresh').set(APP).set('Cookie', cookie);

        // Same cookie, same moment: both succeed and each gets a working token.
        const [a, b] = await Promise.all([refresh(), refresh()]);
        expect([a.status, b.status]).toEqual([200, 200]);
        for (const res of [a, b]) {
            expect((await request(app).post('/api/auth/refresh').set(APP).set('Cookie', cookieOf(res))).status).toBe(200);
        }

        // The same token long after it was swapped: treated as stolen, everyone is signed out.
        await User.updateOne({ email: people.p2.email }, { $set: { 'refreshHistory.$[].at': new Date(Date.now() - 60 * 1000) } });
        expect((await refresh()).status).toBe(401);
        expect((await people.p2.agent.post('/api/auth/refresh').set(APP)).status).toBe(401);

        // A token that was simply signed out ends only its own device, nobody else's.
        const mine = cookieOf(await request(app).post('/api/auth/login').send({ email: people.p3.email, password: PASSWORD }));
        await request(app).post('/api/auth/logout').set(APP).set('Cookie', mine);
        expect((await request(app).post('/api/auth/refresh').set(APP).set('Cookie', mine)).status).toBe(401);
        expect((await people.p3.agent.post('/api/auth/refresh').set(APP)).status).toBe(200);
    });

    it('cannot promote yourself to organizer through the profile', async () => {
        await request(app).put('/api/me').set(auth('p1')).send({ role: 'organizer', name: 'p1' });
        const me = await request(app).get('/api/me').set(auth('p1'));
        expect(me.body.user.role).toBe('member');
    });

    it('members cannot use organizer routes', async () => {
        expect((await request(app).post('/api/matches').set(auth('p1')).send({ place: 'X', kickoff: new Date().toISOString() })).status).toBe(403);
        expect((await request(app).get('/api/organizer/overview').set(auth('p1'))).status).toBe(403);
    });

    it('the squad list never contains contact details or private flags', async () => {
        const res = await request(app).get('/api/players').set(auth('p1'));
        const text = JSON.stringify(res.body);
        expect(res.body).toHaveLength(11);
        expect(text).not.toMatch(/@test\.dev|\+20|concernFlag|selfRating|adjustment|reliability/);
    });

    it('the organizer sees contact details', async () => {
        const res = await request(app).get('/api/organizer/overview').set(auth('boss'));
        const p1 = res.body.members.find(m => m._id === people.p1.playerId);
        expect(p1.contact.email).toBe('p1@test.dev');
        expect(p1.contact.phone).toBe('+20 100 000 0000');
    });
});

describe('Match week', () => {
    it('organizer creates a match', async () => {
        const kickoff = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
        const res = await request(app).post('/api/matches').set(auth('boss'))
            .send({ place: 'The Cage', kickoff, capacity: 10, mapUrl: 'https://maps.google.com/?q=cage' });
        expect(res.status).toBe(201);
        matchId = res.body._id;
    });

    it('fills 10 spots and puts the 11th on the waitlist', async () => {
        for (const key of ['boss', ...Array.from({ length: 9 }, (_, i) => `p${i}`)]) {
            expect((await request(app).post(`/api/matches/${matchId}/rsvp`).set(auth(key)).send({ status: 'in' })).status).toBe(200);
        }
        const res = await request(app).post(`/api/matches/${matchId}/rsvp`).set(auth('p9')).send({ status: 'in' });
        expect(res.body.myPlace).toBe('waitlist');
        // "Maybe" is gone, and the match can't be made smaller than the players already in.
        expect((await request(app).post(`/api/matches/${matchId}/rsvp`).set(auth('p9')).send({ status: 'maybe' })).status).toBe(400);
        expect((await request(app).put(`/api/matches/${matchId}`).set(auth('boss')).send({ capacity: 8 })).status).toBe(400);
        const match = (await request(app).get(`/api/matches/${matchId}`).set(auth('p9'))).body;
        expect(match.rsvp.confirmed).toHaveLength(10);
        expect(match.rsvp.waitlist).toEqual([people.p9.playerId]);
    });

    it('gives the spot to the first on the waitlist when someone drops out, and records the late drop-out', async () => {
        await request(app).post(`/api/matches/${matchId}/rsvp`).set(auth('p8')).send({ status: 'out' });
        const res = await request(app).get(`/api/matches/${matchId}`).set(auth('p9'));
        expect(res.body.myPlace).toBe('confirmed');
        expect(res.body.rsvp.waitlist).toEqual([]);
        expect(JSON.stringify(res.body)).not.toContain('lateDrops');
    });

    it('stores private preferences that only the owner can read', async () => {
        const put = await request(app).put('/api/me/preferences').set(auth('p1'))
            .send({ with: [people.p2.playerId], avoid: [people.p3.playerId] });
        expect(put.status).toBe(200);
        const mine = await request(app).get('/api/me/preferences').set(auth('p1'));
        expect(mine.body.avoid).toEqual([people.p3.playerId]);
        const theirs = await request(app).get('/api/me/preferences').set(auth('p3'));
        expect(theirs.body.avoid).toEqual([]);
    });

    it('rejects too many preferences and picking yourself', async () => {
        const ids = ['p2', 'p3', 'p4', 'p5'].map(k => people[k].playerId);
        expect((await request(app).put('/api/me/preferences').set(auth('p1')).send({ with: ids, avoid: [] })).status).toBe(400);
        expect((await request(app).put('/api/me/preferences').set(auth('p1')).send({ with: [people.p1.playerId], avoid: [] })).status).toBe(400);
    });

    it('suggests balanced teams and only reports preference counts', async () => {
        const res = await request(app).post(`/api/matches/${matchId}/teams/suggest`).set(auth('boss'));
        expect(res.status).toBe(200);
        expect(res.body.options).toHaveLength(3);
        const [best] = res.body.options;
        expect(best.teamA.length + best.teamB.length).toBe(10);
        expect(best.preferencesTotal).toBe(2);
        expect(best.teamA.includes(people.p1.playerId)).not.toBe(best.teamA.includes(people.p3.playerId));
        expect(JSON.stringify(res.body)).not.toMatch(/"avoid"|"with"/);
    });

    it('hides teams from members until published', async () => {
        const { body } = await request(app).post(`/api/matches/${matchId}/teams/suggest`).set(auth('boss'));
        const [best] = body.options;
        await request(app).put(`/api/matches/${matchId}/teams`).set(auth('boss')).send({ teamA: best.teamA, teamB: best.teamB, publish: false });
        expect((await request(app).get(`/api/matches/${matchId}`).set(auth('p1'))).body.teamA).toEqual([]);

        const pub = await request(app).put(`/api/matches/${matchId}/teams`).set(auth('boss')).send({ teamA: best.teamA, teamB: best.teamB, publish: true });
        expect(pub.status).toBe(200);
        expect((await request(app).get(`/api/matches/${matchId}`).set(auth('p1'))).body.teamA).toHaveLength(5);
    });

    it('shows the organizer who has seen the match, not members', async () => {
        await request(app).get(`/api/matches/${matchId}`).set(auth('p7'));
        const org = await request(app).get(`/api/matches/${matchId}`).set(auth('boss'));
        expect(org.body.seen).toContain(people.p7.playerId);
        const member = await request(app).get(`/api/matches/${matchId}`).set(auth('p7'));
        expect(member.body.seen).toBeUndefined();
    });

    it('lets only the organizer notify the group, and not twice in 30 minutes', async () => {
        expect((await request(app).post(`/api/matches/${matchId}/notify`).set(auth('p1')).send({ kind: 'soon' })).status).toBe(403);
        const first = await request(app).post(`/api/matches/${matchId}/notify`).set(auth('boss')).send({ kind: 'soon' });
        expect(first.status).toBe(200);
        expect(first.body.recipients).toBe(9); // everyone confirmed except the organizer
        expect((await request(app).post(`/api/matches/${matchId}/notify`).set(auth('boss')).send({ kind: 'soon' })).status).toBe(429);
        expect((await request(app).post(`/api/matches/${matchId}/notify`).set(auth('boss')).send({ kind: 'message' })).status).toBe(400);
    });

    it('refuses notification kinds that are not ours, including names every object has', async () => {
        for (const kind of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf', '', null, 7, ['soon'], { kind: 'soon' }]) {
            const res = await request(app).post(`/api/matches/${matchId}/notify`).set(auth('boss')).send({ kind });
            // Compared as one object so a failure names the kind that got through.
            expect({ kind, status: res.status }).toEqual({ kind, status: 400 });
        }
    });

    it('refuses teams with players who are not confirmed', async () => {
        const res = await request(app).put(`/api/matches/${matchId}/teams`).set(auth('boss'))
            .send({ teamA: [people.p8.playerId], teamB: [people.p0.playerId] });
        expect(res.status).toBe(400);
    });

    it('records lateness; the player sees their own record, others do not', async () => {
        const late = new Date(Date.now() + 2 * 3600 * 1000 + 15 * 60 * 1000).toISOString();
        const res = await request(app).post(`/api/matches/${matchId}/checkin`).set(auth('boss'))
            .send({ playerId: people.p2.playerId, state: 'arrived', arrivedAt: late });
        expect(res.body.attendance.find(a => a.player === people.p2.playerId).state).toBe('late');

        const mine = await request(app).get(`/api/matches/${matchId}`).set(auth('p2'));
        expect(mine.body.myAttendance.minutesLate).toBe(15);
        const other = await request(app).get(`/api/matches/${matchId}`).set(auth('p1'));
        expect(other.body.attendance).toBeUndefined();
        expect(other.body.myAttendance).toBeNull();
    });

    it('lets a player dispute lateness once, and the organizer decide', async () => {
        const first = await request(app).post(`/api/me/attendance/${matchId}/dispute`).set(auth('p2')).send({ note: 'I was parking outside' });
        expect(first.status).toBe(200);
        const again = await request(app).post(`/api/me/attendance/${matchId}/dispute`).set(auth('p2')).send({ note: 'again' });
        expect(again.status).toBe(400);

        const overview = await request(app).get('/api/organizer/overview').set(auth('boss'));
        expect(overview.body.disputes).toHaveLength(1);
        const decide = await request(app).post('/api/organizer/disputes').set(auth('boss'))
            .send({ matchId, playerId: people.p2.playerId, decision: 'accept' });
        expect(decide.status).toBe(200);

        const record = await request(app).get('/api/me/attendance').set(auth('p2'));
        expect(record.body[0].dispute.state).toBe('accepted');
    });

    it('saves the result and updates everyone\'s stats from it', async () => {
        const match = (await request(app).get(`/api/matches/${matchId}`).set(auth('boss'))).body;
        const scorer = match.teamA[0];
        const res = await request(app).post(`/api/matches/${matchId}/result`).set(auth('boss'))
            .send({ score: { a: 3, b: 1 }, stats: [{ player: scorer, goals: 2 }] });
        expect(res.status).toBe(200);
        expect(res.body.status).toBe('completed');

        const card = (await request(app).get(`/api/players/${scorer}`).set(auth('p1'))).body;
        expect(card.player.stats).toMatchObject({ matches: 1, wins: 1, goals: 2 });
        expect(card.recent[0]).toMatchObject({ result: 'W', score: '3-1', goals: 2 });
    });

    it('cannot enter stats for someone who did not play', async () => {
        const res = await request(app).post(`/api/matches/${matchId}/result`).set(auth('boss'))
            .send({ score: { a: 3, b: 1 }, stats: [{ player: people.p8.playerId, goals: 1 }] });
        expect(res.status).toBe(400);
    });
});

describe('Rating round', () => {
    const fiveTaps = { pace: 4, attack: 4, passing: 4, defence: 4, physical: 4, goalkeeping: 4 };

    it('gives each player 5 people to rate, and nobody sees who rates whom', async () => {
        const task = await request(app).get(`/api/matches/${matchId}/rating-task`).set(auth('p1'));
        expect(task.status).toBe(200);
        expect(task.body.ratees).toHaveLength(5);
        expect(task.body.ratees).not.toContain(people.p1.playerId);

        const match = await request(app).get(`/api/matches/${matchId}`).set(auth('boss'));
        expect(JSON.stringify(match.body)).not.toMatch(/ratingAssignments|mvpVotes|rater/);
    });

    it('rejects rating someone you were not given', async () => {
        const task = (await request(app).get(`/api/matches/${matchId}/rating-task`).set(auth('p1'))).body;
        const notMine = [...Object.keys(task.players)].find(id => !task.ratees.includes(id));
        const ratings = [...task.ratees.slice(0, 3), notMine].map(ratee => ({ ratee, scores: fiveTaps, playAgain: true }));
        expect((await request(app).post(`/api/matches/${matchId}/ratings`).set(auth('p1')).send({ ratings })).status).toBe(400);
    });

    it('accepts one submission per person, then finalizes when everyone is done', async () => {
        const match = (await request(app).get(`/api/matches/${matchId}`).set(auth('boss'))).body;
        const played = [...match.teamA, ...match.teamB];
        const keyOf = (pid) => Object.keys(people).find(k => people[k].playerId === pid);
        const mvp = match.teamA[0];

        for (const pid of played) {
            const key = keyOf(pid);
            const task = (await request(app).get(`/api/matches/${matchId}/rating-task`).set(auth(key))).body;
            const ratings = task.ratees.map(ratee => ({ ratee, scores: fiveTaps, playAgain: true }));
            const res = await request(app).post(`/api/matches/${matchId}/ratings`).set(auth(key))
                .send({ ratings, mvp: pid === mvp ? match.teamA[1] : mvp });
            expect(res.status).toBe(200);
        }

        const key = keyOf(played[0]);
        const task = (await request(app).get(`/api/matches/${matchId}/rating-task`).set(auth(key))).body;
        const again = await request(app).post(`/api/matches/${matchId}/ratings`).set(auth(key))
            .send({ ratings: task.ratees.map(ratee => ({ ratee, scores: fiveTaps, playAgain: true })) });
        expect(again.status).toBe(400);

        const after = (await request(app).get(`/api/matches/${matchId}`).set(auth('p1'))).body;
        expect(after.ratings.finalized).toBe(true);
        expect(after.mvp).toBe(mvp);
    });

    it('shows the peer breakdown to the organizer once 4+ people rated, and never the parts to the player', async () => {
        const me = (await request(app).get('/api/me').set(auth('p1'))).body;
        expect(me.player.peer).toBeUndefined();
        expect(typeof me.player.overall).toBe('number');
        expect(me.player.medals).toHaveLength(23);
        const row = (await request(app).get('/api/organizer/overview').set(auth('boss'))).body.members.find(m => m._id === people.p1.playerId);
        expect(row.peer.raterCount).toBe(5);
        // Five "above" answers move pace a fifth of the way, times 5/7, from 65 (a self-rating of 70) towards 77.
        expect(row.peer.attrs.pace).toBe(67);
        expect(row.provisional).toBe(false);
    });
});

describe('Organizer favourites and match details', () => {
    it('stars and un-stars a player, for the organizer only', async () => {
        const id = people.p2.playerId;
        expect((await request(app).put(`/api/organizer/players/${id}/favorite`).set(auth('p1')).send({ favorite: true })).status).toBe(403);
        expect((await request(app).put(`/api/organizer/players/${id}/favorite`).set(auth('boss')).send({ favorite: true })).body).toEqual([id]);
        const overview = (await request(app).get('/api/organizer/overview').set(auth('boss'))).body;
        expect(overview.members.find(m => m._id === id).favorite).toBe(true);
        expect((await request(app).put(`/api/organizer/players/${id}/favorite`).set(auth('boss')).send({ favorite: false })).body).toEqual([]);
        expect((await request(app).get('/api/organizer/favorites').set(auth('boss'))).body).toEqual([]);
    });

    it('sends the match details to the players who are in', async () => {
        const kickoff = new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString();
        const match = (await request(app).post('/api/matches').set(auth('boss')).send({ place: 'Details Arena', kickoff })).body;
        expect((await request(app).post(`/api/matches/${match._id}/rsvp`).set(auth('p1')).send({ status: 'in' })).status).toBe(200);
        const sent = await request(app).post(`/api/matches/${match._id}/notify`).set(auth('boss')).send({ kind: 'details' });
        expect(sent.status).toBe(200);
        expect(sent.body.recipients).toBe(1);
        await request(app).delete(`/api/matches/${match._id}`).set(auth('boss'));
    });
});

describe('Notifications on the dashboard and share links', () => {
    it('counts phones with notifications and moves a shared phone to whoever signed in last', async () => {
        const subscription = { endpoint: 'https://push.example.com/abc123', keys: { p256dh: 'p'.repeat(40), auth: 'a'.repeat(20) } };
        const stats = async () => (await request(app).get('/api/organizer/overview').set(auth('boss'))).body;
        expect((await request(app).post('/api/me/push').set(auth('p1')).send({ subscription })).status).toBe(200);
        let overview = await stats();
        expect(overview.stats.pushOn).toBe(1);
        expect(overview.stats.emailOn).toBe(overview.stats.members);
        expect(overview.members.find(m => m._id === people.p1.playerId).usage.push).toBe(true);

        await request(app).post('/api/me/push').set(auth('p2')).send({ subscription });
        overview = await stats();
        expect(overview.stats.pushOn).toBe(1);
        expect(overview.members.find(m => m._id === people.p1.playerId).usage.push).toBe(false);

        await request(app).put('/api/me').set(auth('p1')).send({ emailNotifications: false });
        expect((await stats()).stats.emailOn).toBe(overview.stats.members - 1);
        await request(app).delete('/api/me/push').set(auth('p2')).send({ endpoint: subscription.endpoint });
    });

    it('gives the invite code for share links to the organizer only', async () => {
        expect((await request(app).get('/api/organizer/invite').set(auth('p1'))).status).toBe(403);
        expect((await request(app).get('/api/organizer/invite').set(auth('boss'))).body.inviteCode).toBeTruthy();
    });

    it('announces the changes the dashboard cares about', async () => {
        const { topicFor } = await import('../services/eventsService.js');
        expect(topicFor('POST', '/me/push')).toEqual({ topic: 'group' });
        expect(topicFor('POST', '/auth/register')).toEqual({ topic: 'players' });
        expect(topicFor('POST', '/auth/login')).toBeNull();
        expect(topicFor('PUT', '/me/preferences')).toBeNull();
    });
});

describe('Messages, check-in after the match, and clear length rules', () => {
    it('keeps the organizer\'s message on the match for everyone to read', async () => {
        const kickoff = new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString();
        const match = (await request(app).post('/api/matches').set(auth('boss')).send({ place: 'Message Field', kickoff })).body;
        await request(app).post(`/api/matches/${match._id}/rsvp`).set(auth('p1')).send({ status: 'in' });
        const sent = await request(app).post(`/api/matches/${match._id}/notify`).set(auth('boss')).send({ kind: 'message', note: 'Bring a white shirt' });
        expect(sent.status).toBe(200);
        expect(sent.body.match.messages[0]).toMatchObject({ kind: 'message', text: 'Bring a white shirt', recipients: 1 });
        const seen = (await request(app).get(`/api/matches/${match._id}`).set(auth('p2'))).body;
        expect(seen.messages[0].text).toBe('Bring a white shirt');
        expect(seen.messages[0].recipients).toBeUndefined();

        // Checking someone in long after kick-off needs the minutes, not "now".
        const { default: Match } = await import('../models/Match.js');
        await Match.updateOne({ _id: match._id }, { $set: { kickoff: new Date(Date.now() - 2 * 24 * 3600 * 1000) } });
        const pid = people.p1.playerId;
        expect((await request(app).post(`/api/matches/${match._id}/checkin`).set(auth('boss')).send({ playerId: pid, state: 'arrived' })).status).toBe(400);
        const late = await request(app).post(`/api/matches/${match._id}/checkin`).set(auth('boss')).send({ playerId: pid, state: 'arrived', minutesLate: 12 });
        expect(late.body.attendance[0]).toMatchObject({ state: 'late', minutesLate: 12 });
        await request(app).delete(`/api/matches/${match._id}`).set(auth('boss'));
    });

    it('tells people the minimum length instead of a vague error', async () => {
        const res = await request(app).post('/api/me/feedback').set(auth('p2')).send({ message: 'too short' });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe('Your message needs at least 10 characters');
    });
});

describe('Kick-off: replies lock and the match becomes history', () => {
    it('closes replies at kick-off, lists it under Past, and asks the organizer for the result', async () => {
        const { default: Match } = await import('../models/Match.js');
        const { runDueJobs } = await import('../services/schedulerService.js');
        const hour = 3600 * 1000;
        const created = (await request(app).post('/api/matches').set(auth('boss'))
            .send({ place: 'History Park', kickoff: new Date(Date.now() + 5 * hour).toISOString() })).body;
        const id = created._id;
        expect(created.kickedOff).toBe(false);
        await request(app).post(`/api/matches/${id}/rsvp`).set(auth('p1')).send({ status: 'in' });

        // Three hours after kick-off, with no result entered.
        await Match.updateOne({ _id: id }, { $set: { kickoff: new Date(Date.now() - 3 * hour) } });
        expect((await request(app).post(`/api/matches/${id}/rsvp`).set(auth('p1')).send({ status: 'out' })).status).toBe(400);
        expect((await request(app).post(`/api/matches/${id}/notify`).set(auth('boss')).send({ kind: 'ask' })).status).toBe(400);
        const upcoming = (await request(app).get('/api/matches?scope=upcoming').set(auth('p1'))).body.matches.map(m => m._id);
        const past = (await request(app).get('/api/matches?scope=past').set(auth('p1'))).body.matches;
        expect(upcoming).not.toContain(id);
        expect(past.find(m => m._id === id)).toMatchObject({ kickedOff: true, status: 'upcoming' });

        // Only the organizer can still change it.
        expect((await request(app).post(`/api/matches/${id}/roster`).set(auth('p1')).send({ playerId: people.p2.playerId, status: 'in' })).status).toBe(403);
        expect((await request(app).post(`/api/matches/${id}/roster`).set(auth('boss')).send({ playerId: people.p2.playerId, status: 'in' })).status).toBe(200);

        // One result reminder (opening the list already ran the jobs), not a second one straight after.
        await runDueJobs({ force: true });
        expect((await runDueJobs({ force: true })).results).toBe(0);
        const seen = (await request(app).get(`/api/matches/${id}`).set(auth('boss'))).body;
        expect(seen.notifications.map(n => n.kind)).toContain('result1');
        await request(app).delete(`/api/matches/${id}`).set(auth('boss'));
    });
});

describe('Weekly repeat and automatic reminders', () => {
    it('reminds the group the day before, once, and creates next week\'s match at kick-off', async () => {
        const { default: Match } = await import('../models/Match.js');
        const { runDueJobs } = await import('../services/schedulerService.js');
        const hour = 3600 * 1000;
        const kickoff = new Date(Date.now() + 23 * hour);
        const created = await request(app).post('/api/matches').set(auth('boss'))
            .send({ place: 'Weekly Arena', kickoff: kickoff.toISOString(), repeatWeekly: true });
        expect(created.body.repeatWeekly).toBe(true);
        const id = created.body._id;
        await request(app).post(`/api/matches/${id}/rsvp`).set(auth('p1')).send({ status: 'in' });

        // A match created moments ago is not reminded about: "New match" has just gone out.
        expect((await runDueJobs({ force: true })).reminders).toBe(0);
        await Match.collection.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: { createdAt: new Date(Date.now() - 5 * hour) } });
        expect((await runDueJobs({ force: true })).reminders).toBe(1);
        expect((await runDueJobs({ force: true })).reminders).toBe(0);
        const seen = (await request(app).get(`/api/matches/${id}`).set(auth('boss'))).body;
        expect(seen.notifications.map(n => n.kind)).toContain('auto24');

        // Kick-off passes: next week's match appears, exactly once.
        await Match.updateOne({ _id: id }, { $set: { kickoff: new Date(Date.now() - hour) } });
        expect((await runDueJobs({ force: true })).spawned).toBe(1);
        expect((await runDueJobs({ force: true })).spawned).toBe(0);
        const upcoming = (await request(app).get('/api/matches').set(auth('p1'))).body.matches.filter(m => m.place === 'Weekly Arena');
        const next = upcoming.find(m => m._id !== id);
        expect(next).toMatchObject({ repeatWeekly: true, status: 'upcoming' });
        expect(Math.round((new Date(next.kickoff) - Date.now()) / (24 * hour))).toBe(7);

        // The organizer can stop the series; turning reminders off silences them.
        expect((await request(app).put(`/api/matches/${next._id}`).set(auth('boss')).send({ repeatWeekly: false })).body.repeatWeekly).toBe(false);
        expect((await request(app).put('/api/organizer/settings').set(auth('boss')).send({ autoReminders: false })).body.autoReminders).toBe(false);
        for (const m of [...upcoming, { _id: id }]) await request(app).delete(`/api/matches/${m._id}`).set(auth('boss'));
    });
});

describe('Usage stats and Google sign-in', () => {
    it('gives the organizer usage numbers without anyone\'s answers', async () => {
        const res = await request(app).get('/api/organizer/overview').set(auth('boss'));
        expect(res.body.stats.members).toBe(11);
        expect(res.body.stats.active7).toBeGreaterThan(0);
        const p1 = res.body.members.find(m => m._id === people.p1.playerId);
        expect(p1.usage.replies).toBe(1);
        expect(JSON.stringify(res.body)).not.toMatch(/playAgain|mvpVotes|"avoid"/);
    });

    it('reports Google sign-in as not set up without a client id', async () => {
        expect((await request(app).get('/api/config')).body.googleClientId).toBeNull();
        expect((await request(app).post('/api/auth/google').send({ credential: 'x' })).status).toBe(503);
    });

    it('rejects a forged Google sign-up token', async () => {
        const res = await request(app).post('/api/auth/google/complete')
            .send({ signupToken: 'forged', phone: '+201000000000', position: 'MID', consent: true });
        expect(res.status).toBe(400);
    });
});

describe('Account deletion', () => {
    it('deletes an account and everything personal about it', async () => {
        // The organizer starred them: a deleted account must not stay in that list.
        await request(app).put(`/api/organizer/players/${people.p9.playerId}/favorite`).set(auth('boss')).send({ favorite: true });
        expect((await request(app).delete('/api/me').set(auth('p9')).send({ password: 'wrong' })).status).toBe(400);
        expect((await request(app).delete('/api/me').set(auth('p9')).send({ password: PASSWORD })).status).toBe(200);
        expect((await request(app).get('/api/organizer/favorites').set(auth('boss'))).body).not.toContain(people.p9.playerId);
        expect((await request(app).get('/api/players').set(auth('p1'))).body.some(p => p._id === people.p9.playerId)).toBe(false);
        expect((await request(app).post('/api/auth/login').send({ email: 'p9@test.dev', password: PASSWORD })).status).toBe(401);
    });

    it('the organizer account cannot be deleted from the app', async () => {
        expect((await request(app).delete('/api/me').set(auth('boss')).send({ password: PASSWORD })).status).toBe(400);
    });
});
