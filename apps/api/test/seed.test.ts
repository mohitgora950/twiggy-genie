import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from './helpers/app.js';
import { dishes, restaurants, users } from '../src/db/schema.js';
import { DEMO_USER, seed } from '../src/db/seed.js';
import { createTestDb } from './helpers/db.js';

const { db, close } = await createTestDb();
afterAll(close);

beforeAll(async () => {
  await seed(db);
  await db.update(dishes).set({ price: 1 }).where(eq(dishes.id, 'D0001'));
  await seed(db);
});

describe('seed', () => {
  it('has 120 restaurants, 3000 dishes and one demo user after running twice', async () => {
    expect(await db.$count(restaurants)).toBe(120);
    expect(await db.$count(dishes)).toBe(3000);
    expect(await db.$count(users)).toBe(1);
  });

  it('restores changed rows to the dataset values', async () => {
    const [dish] = await db.select().from(dishes).where(eq(dishes.id, 'D0001'));

    expect(dish).toEqual({
      id: 'D0001',
      restaurantId: 'R001',
      name: 'Mysore Masala Dosa',
      vegType: 'veg',
      jainFriendly: false,
      spiceLevel: 4,
      allergens: [],
      price: 343,
      prepMinutes: 10,
      rating: 4.1,
    });
  });

  it('creates a demo user who can log in', async () => {
    const { email, password } = DEMO_USER;
    const res = await request(createTestApp(db)).post('/api/auth/login').send({ email, password });

    expect(res.status).toBe(200);
  });
});
