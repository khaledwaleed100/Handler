import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { figure as checkFigure } from '../utils/validate.js';
import { FIGURE_OPTIONS, cleanFigure } from '../models/figure.js';

const FIGURE = { skin: 's3', hair: 'curly', hairColour: 'black', beard: 'stubble', brows: 'normal', boots: 'gold', pose: 'kneeslide', shirt: 'maroon' };

describe('Avatar choices', () => {
    it('accepts a full set of allowed choices and stamps the version', () => {
        expect(checkFigure(FIGURE)).toEqual({ v: 1, ...FIGURE });
        expect(checkFigure({ ...FIGURE, v: 7 })).toEqual({ v: 1, ...FIGURE });
    });

    it('refuses missing, unknown or extra choices', () => {
        expect(() => checkFigure({ ...FIGURE, hair: 'ponytail' })).toThrow(/hair/);
        const { boots, ...noBoots } = FIGURE; // eslint-disable-line no-unused-vars
        expect(() => checkFigure(noBoots)).toThrow(/boots/);
        expect(() => checkFigure({ ...FIGURE, url: 'https://evil.example' })).toThrow();
        expect(() => checkFigure('s3')).toThrow();
        expect(() => checkFigure([FIGURE])).toThrow();
    });

    it('gives avatars saved before shirt colours the green shirt, and refuses unknown colours', () => {
        const { shirt, ...old } = FIGURE; // eslint-disable-line no-unused-vars
        expect(checkFigure(old)).toEqual({ v: 1, ...old, shirt: 'green' });
        expect(cleanFigure({ v: 1, ...old })).toEqual({ v: 1, ...old, shirt: 'green' });
        expect(() => checkFigure({ ...FIGURE, shirt: 'pink' })).toThrow(/shirt/);
    });

    it('shows avatars saved with a removed pose in the nearest one', () => {
        expect(cleanFigure({ v: 1, ...FIGURE, pose: 'thumbs' }).pose).toBe('celebrate');
        expect(cleanFigure({ v: 1, ...FIGURE, pose: 'point' }).pose).toBe('stand');
        expect(cleanFigure({ v: 1, ...FIGURE, pose: 'arms' }).pose).toBe('stand');
        expect(checkFigure({ ...FIGURE, pose: 'hips' }).pose).toBe('stand');
        expect(checkFigure({ ...FIGURE, pose: 'thumbs' }).pose).toBe('celebrate');
    });

    it('lets the avatar be removed', () => {
        expect(checkFigure(null)).toBeNull();
    });

    it('cleans a stored avatar to the same shape every time', () => {
        expect(cleanFigure({ ...FIGURE, v: 1, _junk: 1 })).toEqual({ v: 1, ...FIGURE });
        expect(cleanFigure(null)).toBeNull();
        for (const [k, list] of Object.entries(FIGURE_OPTIONS)) expect(list).toContain(FIGURE[k] ?? list[0]);
    });
});

let mongoServer, app, inviteCode;
const people = {};
const auth = (key) => ({ Authorization: `Bearer ${people[key].token}` });
const all = (n) => ({ pace: n, attack: n, passing: n, defence: n, physical: n, goalkeeping: n });

const signUp = async (key, extra = {}) => {
    const res = await request(app).post('/api/auth/register').send({
        email: `${key}@test.dev`, password: 'secret123', name: key, phone: '+20 100 000 0000', position: 'MID',
        selfRating: all(70), consent: true, inviteCode, ...extra
    });
    expect(res.status).toBe(201);
    people[key] = { token: res.body.accessToken, playerId: res.body.player._id };
};
const card = async (viewer, key) => (await request(app).get(`/api/players/${people[key].playerId}`).set(auth(viewer))).body.player;

describe('Saving an avatar', () => {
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
        await signUp('boss', { inviteCode: undefined, setupCode: 'setup-code-1234' });
        inviteCode = (await request(app).get('/api/organizer/invite').set(auth('boss'))).body.inviteCode;
        for (const key of ['omar', 'seif']) await signUp(key);
    }, 120000);

    afterAll(async () => {
        await mongoose.disconnect();
        await mongoServer?.stop();
    });

    it('has none until the player makes one', async () => {
        expect((await card('seif', 'omar')).figure).toBeNull();
    });

    it('saves the choices and shows them on the card to everyone', async () => {
        const res = await request(app).put('/api/me/figure').set(auth('omar')).send({ figure: FIGURE });
        expect(res.status).toBe(200);
        expect(res.body.player).toMatchObject({ myFigure: { v: 1, ...FIGURE }, showFigure: true, figure: { v: 1, ...FIGURE } });
        expect((await card('seif', 'omar')).figure).toEqual({ v: 1, ...FIGURE });
    });

    it('keeps the photo on the card when the player prefers it, but keeps the avatar for editing', async () => {
        const res = await request(app).put('/api/me/figure').set(auth('omar')).send({ show: false });
        expect(res.body.player).toMatchObject({ showFigure: false, myFigure: { v: 1, ...FIGURE }, figure: null });
        expect((await card('seif', 'omar')).figure).toBeNull();
        expect((await card('seif', 'omar')).photoOnly).toBe(true);
        await request(app).put('/api/me/figure').set(auth('omar')).send({ show: true });
        expect((await card('seif', 'omar')).photoOnly).toBe(false);
        expect((await card('seif', 'omar')).figure).toEqual({ v: 1, ...FIGURE });
    });

    it('refuses bad choices and leaves the saved avatar alone', async () => {
        for (const body of [{ figure: { ...FIGURE, skin: 'blue' } }, { figure: 'x' }, { show: 'yes' }, {}]) {
            expect((await request(app).put('/api/me/figure').set(auth('omar')).send(body)).status).toBe(400);
        }
        expect((await card('seif', 'omar')).figure).toEqual({ v: 1, ...FIGURE });
    });

    it('can be removed, and only ever changes your own avatar', async () => {
        await request(app).put('/api/me/figure').set(auth('seif')).send({ figure: { ...FIGURE, hair: 'quiff' } });
        expect((await card('seif', 'omar')).figure.hair).toBe('curly');
        const res = await request(app).put('/api/me/figure').set(auth('omar')).send({ figure: null });
        expect(res.body.player).toMatchObject({ myFigure: null, figure: null });
        expect((await request(app).put('/api/me/figure').send({ figure: FIGURE })).status).toBe(401);
    });
});
