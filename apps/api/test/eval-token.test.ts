import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createTestApp } from './helpers/app.js';
import { apiTokens } from '../src/db/schema.js';
import { hashToken } from '../src/repositories/tokens.js';
import { createTestDb } from './helpers/db.js';

const { db, close } = await createTestDb();
const app = createTestApp(db);
afterAll(close);

const profile = { diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 };

function createToken(body: object) {
  return request(app).post('/api/eval/token').send(body);
}

async function userFor(body: object) {
  const res = await createToken(body);
  expect(res.status).toBe(200);
  const me = await request(app).get('/api/me').auth(res.body.token, { type: 'bearer' });
  return me.body.user;
}

describe('POST /api/eval/token', () => {
  it('returns only a token, for a user with exactly that profile', async () => {
    const res = await createToken(profile);
    expect(Object.keys(res.body)).toEqual(['token']);

    expect(await userFor(profile)).toMatchObject({
      email: expect.stringMatching(/^eval\+[0-9a-f-]{36}@twiggy\.test$/),
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      default_budget: 500,
      lat: 12.9716,
      lng: 77.5946,
    });
  });

  it('creates a new user every time', async () => {
    expect((await userFor(profile)).id).not.toBe((await userFor(profile)).id);
  });

  it('expires after 24 hours', async () => {
    const res = await createToken(profile);
    const [row] = await db
      .select()
      .from(apiTokens)
      .where(eq(apiTokens.tokenHash, hashToken(res.body.token)));

    const hours = ((row?.expiresAt.getTime() ?? 0) - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23.9);
    expect(hours).toBeLessThanOrEqual(24);
  });

  it.each(['veg', 'jain', 'eggetarian', 'nonveg'])('accepts %s without a budget', async (diet) => {
    const user = await userFor({ diet, allergens: [], city: 'Delhi' });
    expect(user).toMatchObject({ diet, allergens: [], default_budget: null });
  });

  it('understands common spellings of allergens and cities', async () => {
    const allergens = ['Peanuts', 'nuts', 'Milk'];
    const user = await userFor({ ...profile, allergens, city: 'bangalore' });

    expect(user.allergens).toEqual(['dairy', 'peanut', 'tree_nut']);
    expect(user.city).toBe('Bengaluru');
  });

  it('accepts an allergen it does not track and keeps it', async () => {
    const user = await userFor({ ...profile, allergens: ['mustard', 'peanut'] });

    expect(user.allergens).toEqual(['peanut']);
    expect(user.untracked_allergens).toEqual(['mustard']);
  });

  it('creates users who cannot log in with a password', async () => {
    const { email } = await userFor(profile);
    const res = await request(app).post('/api/auth/login').send({ email, password: 'anything' });

    expect(res.status).toBe(401);
  });
});
