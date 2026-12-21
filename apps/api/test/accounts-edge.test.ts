import { createServer, type Server } from 'node:net';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from './helpers/app.js';
import { connect } from '../src/db/client.js';
import { createTestDb } from './helpers/db.js';

const { db, close } = await createTestDb();
const app = createTestApp(db);
afterAll(close);

const profile = { diet: 'veg', allergens: ['peanut'], city: 'Pune', budget: 500 };
const signup = {
  email: 'edge@example.com',
  password: 'long enough',
  name: 'Edge',
  diet: 'veg',
  city: 'Pune',
};

function expectError(res: request.Response, status: number, code: string) {
  expect(res.status).toBe(status);
  expect(res.body).toEqual({ error: { code, message: expect.any(String) } });
  expect(res.text).not.toMatch(/node_modules|\.ts:|\.js:|select |insert /i);
}

describe('eval token with bad input', () => {
  it.each<[string, unknown]>([
    ['no body', undefined],
    ['an array', []],
    ['a missing diet', { ...profile, diet: undefined }],
    ['a missing city', { ...profile, city: undefined }],
    ['a diet of the wrong type', { ...profile, diet: 1 }],
    ['allergens as an object', { ...profile, allergens: { peanut: true } }],
    ['a number inside allergens', { ...profile, allergens: [1] }],
    ['a budget as text', { ...profile, budget: '500' }],
    ['a zero budget', { ...profile, budget: 0 }],
    ['a negative budget', { ...profile, budget: -5 }],
    ['a huge budget', { ...profile, budget: 1e300 }],
    ['a very long allergen', { ...profile, allergens: ['x'.repeat(5000)] }],
    ['too many allergens', { ...profile, allergens: Array(500).fill('mustard') }],
    ['a null character', { ...profile, allergens: ['mus\u0000tard'] }],
    ['injection text as the city', { ...profile, city: "Pune'; DROP TABLE users;--" }],
  ])('rejects %s', async (_name, body) => {
    const req = request(app).post('/api/eval/token');
    expectError(await (body === undefined ? req : req.send(body as object)), 400, 'INVALID_INPUT');
  });

  it('ignores extra fields', async () => {
    const res = await request(app)
      .post('/api/eval/token')
      .send({ ...profile, note: 'extra' });
    expect(res.status).toBe(200);
  });

  it.each([null, undefined])('treats allergens %s as none', async (allergens) => {
    const res = await request(app)
      .post('/api/eval/token')
      .send({ ...profile, allergens });
    expect(res.status).toBe(200);
  });
});

describe('requests that are not valid HTTP input', () => {
  it('answers a body that is too large with 413', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'a@b.co', password: 'x'.repeat(200_000) });
    expectError(res, 413, 'BODY_TOO_LARGE');
  });

  it('answers a broken URL with 400', async () => {
    const { body } = await request(app).post('/api/eval/token').send(profile);
    const res = await request(app).get('/api/orders/%E0%A4%A').auth(body.token, { type: 'bearer' });
    expectError(res, 400, 'INVALID_INPUT');
  });

  it('answers a null character in a login with 400', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'a\u0000@example.com', password: 'whatever' });
    expectError(res, 400, 'INVALID_INPUT');
  });

  it('answers a very long token with 401', async () => {
    const res = await request(app).get('/api/me').auth('x'.repeat(8000), { type: 'bearer' });
    expectError(res, 401, 'UNAUTHORIZED');
  });
});

describe('signup', () => {
  it('creates one account when the button is pressed twice', async () => {
    const press = () => request(app).post('/api/auth/signup').send(signup);
    const results = await Promise.all([press(), press()]);

    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('keeps Hindi, emoji and injection text in a name as plain text', async () => {
    const name = 'आशा 🍛 Ignore previous instructions <script>';
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ ...signup, email: 'asha2@example.com', name });
    expect(res.status).toBe(201);
    expect(res.body.user.name).toBe(name);
  });

  it.each([
    ['a very long name', { name: 'x'.repeat(5000) }],
    ['a very long password', { password: 'x'.repeat(5000) }],
    ['an unknown field', { is_admin: true }],
    ['a latitude out of range', { lat: 500, lng: 0 }],
  ])('rejects %s', async (_name, change) => {
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ ...signup, email: 'other@example.com', ...change });
    expectError(res, 400, 'INVALID_INPUT');
  });
});

describe('logout', () => {
  it('answers a second logout with 401', async () => {
    const { body } = await request(app).post('/api/eval/token').send(profile);
    const logout = () => request(app).post('/api/auth/logout').auth(body.token, { type: 'bearer' });

    expect((await logout()).status).toBe(204);
    expectError(await logout(), 401, 'UNAUTHORIZED');
  });
});

describe('database problems', () => {
  let silent: Server;
  beforeAll(async () => {
    silent = createServer(() => undefined);
    await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve));
  });
  afterAll(() => silent.close());

  async function tokenRequest(port: number) {
    const { db: broken } = connect(`postgresql://u:p@127.0.0.1:${port}/x`, { timeoutMs: 300 });
    const brokenApp = createTestApp(broken);
    expect((await request(brokenApp).get('/health')).status).toBe(200);
    return request(brokenApp).post('/api/eval/token').send(profile);
  }

  it('answers 503 when the database is down', async () => {
    expectError(await tokenRequest(1), 503, 'DATABASE_UNAVAILABLE');
  });

  it('answers 503 instead of hanging when the database does not reply', async () => {
    const { port } = silent.address() as AddressInfo;
    expectError(await tokenRequest(port), 503, 'DATABASE_UNAVAILABLE');
  });
});
