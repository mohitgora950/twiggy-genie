import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { apiTokens, users } from '../src/db/schema.js';
import { hashToken } from '../src/repositories/tokens.js';
import { createTestDb } from './helpers/db.js';

const { db, close } = await createTestDb();
const app = createApp(db);
afterAll(close);

const asha = {
  email: 'Asha@Example.com',
  password: 'correct horse',
  name: 'Asha',
  diet: 'jain',
  allergens: ['peanut'],
  city: 'Pune',
  default_budget: 400,
};

let token: string;

beforeAll(async () => {
  const res = await request(app).post('/api/auth/signup').send(asha);
  expect(res.status).toBe(201);
  token = res.body.token;
});

function me(bearer: string) {
  return request(app).get('/api/me').auth(bearer, { type: 'bearer' });
}

function logIn(email: string, password: string) {
  return request(app).post('/api/auth/login').send({ email, password });
}

describe('signup', () => {
  it('creates a profile at the city centre and never returns the password', async () => {
    const res = await me(token);

    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({
      id: expect.any(String),
      email: 'asha@example.com',
      name: 'Asha',
      diet: 'jain',
      allergens: ['peanut'],
      default_budget: 400,
      city: 'Pune',
      address_text: 'Pune city centre',
      lat: 18.5204,
      lng: 73.8567,
    });
  });

  it('stores only hashes of the password and token', async () => {
    const [user] = await db.select().from(users).where(eq(users.email, 'asha@example.com'));
    const tokens = await db.select().from(apiTokens);

    expect(user?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(tokens.map((t) => t.tokenHash)).toContain(hashToken(token));
    expect(JSON.stringify(tokens)).not.toContain(token);
  });

  it('rejects an email that is already used, ignoring case', async () => {
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ ...asha, email: 'ASHA@example.com' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  it.each([
    ['a short password', { password: 'short' }],
    ['a bad email', { email: 'nope' }],
    ['an unknown diet', { diet: 'keto' }],
    ['an unknown city', { city: 'Paris' }],
    ['an unknown allergen', { allergens: ['kryptonite'] }],
    ['a missing diet', { diet: undefined }],
    ['lat without lng', { lat: 18.5 }],
  ])('rejects %s', async (_name, change) => {
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ ...asha, email: 'new@example.com', ...change });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_INPUT');
  });
});

describe('login and logout', () => {
  it('logs in, and logout ends only that session', async () => {
    const login = await logIn('asha@example.com', asha.password);
    expect(login.status).toBe(200);
    expect((await me(login.body.token)).status).toBe(200);

    const logout = await request(app)
      .post('/api/auth/logout')
      .auth(login.body.token, { type: 'bearer' });
    expect(logout.status).toBe(204);
    expect((await me(login.body.token)).status).toBe(401);
    expect((await me(token)).status).toBe(200);
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const wrong = await logIn(asha.email, 'wrong password');
    const unknown = await logIn('nobody@example.com', 'wrong password');

    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
  });
});

describe('bearer tokens', () => {
  it('rejects missing, malformed and unknown tokens', async () => {
    expect((await request(app).get('/api/me')).status).toBe(401);
    expect((await request(app).get('/api/me').set('Authorization', 'Basic abc')).status).toBe(401);
    expect((await me('not-a-token')).status).toBe(401);
  });

  it('rejects an expired token', async () => {
    const login = await logIn(asha.email, asha.password);
    await db
      .update(apiTokens)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(apiTokens.tokenHash, hashToken(login.body.token)));

    expect((await me(login.body.token)).status).toBe(401);
  });
});

describe('PATCH /api/me', () => {
  function patch(body: object) {
    return request(app).patch('/api/me').auth(token, { type: 'bearer' }).send(body);
  }

  it('changes only the fields that were sent', async () => {
    const res = await patch({ allergens: ['Tree Nuts', 'soy'], default_budget: null });

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({
      allergens: ['tree_nut', 'soy'],
      default_budget: null,
      diet: 'jain',
      city: 'Pune',
    });
  });

  it('keeps coordinates sent with an address', async () => {
    const res = await patch({ address_text: '12 FC Road', lat: 18.52, lng: 73.84 });

    expect(res.body.user).toMatchObject({ address_text: '12 FC Road', lat: 18.52, lng: 73.84 });
  });

  it('moves to the new city centre when only the city changes', async () => {
    const res = await patch({ city: 'Mumbai' });

    expect(res.body.user).toMatchObject({
      city: 'Mumbai',
      address_text: 'Mumbai city centre',
      lat: 19.076,
      lng: 72.8777,
    });
  });

  it('rejects an empty change and fields that cannot be changed', async () => {
    expect((await patch({})).status).toBe(400);
    expect((await patch({ email: 'other@example.com' })).status).toBe(400);
  });
});
