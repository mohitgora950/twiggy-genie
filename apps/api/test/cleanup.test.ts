import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, expect, it } from 'vitest';
import { carts, users } from '../src/db/schema.js';
import { DEMO_USER, seed } from '../src/db/seed.js';
import { deleteTestUsers, findTestUsers } from '../src/services/cleanup.js';
import { createTestApp } from './helpers/app.js';
import { pickDish } from './helpers/dataset.js';
import { createTestDb } from './helpers/db.js';

const { db, close } = await createTestDb();
await seed(db);
const app = createTestApp(db);
afterAll(close);

async function evalUser() {
  const res = await request(app)
    .post('/api/eval/token')
    .send({ diet: 'veg', allergens: [], city: 'Bengaluru' });
  const me = await request(app).get('/api/me').auth(res.body.token, { type: 'bearer' });
  return { id: me.body.user.id as string, token: res.body.token as string };
}

it('lists and deletes only test users made before the time, with all they own', async () => {
  const old = await evalUser();
  const added = await request(app)
    .post('/api/cart/items')
    .auth(old.token, { type: 'bearer' })
    .send({ dish_id: pickDish((dish) => dish.veg_type === 'veg').id, quantity: 1 });
  expect(added.status).toBe(200);
  const signup = await request(app).post('/api/auth/signup').send({
    email: 'eval+looks-like-one@twiggy.test',
    password: 'a long password',
    name: 'Real Person',
    diet: 'veg',
    allergens: [],
    city: 'Bengaluru',
  });
  expect(signup.status).toBe(201);
  const cutoff = new Date(Date.now() + 1000);
  await new Promise((resolve) => setTimeout(resolve, 1100));
  const later = await evalUser();

  const found = await findTestUsers(db, cutoff);
  expect(found.map(({ id }) => id)).toEqual([old.id]);
  expect(found[0]).toMatchObject({ orders: 0 });

  expect(await deleteTestUsers(db, [old.id])).toBe(1);
  const left = await db.select({ id: users.id, email: users.email }).from(users);
  expect(left.map(({ id }) => id)).toContain(later.id);
  expect(left.map(({ email }) => email)).toEqual(
    expect.arrayContaining([DEMO_USER.email, 'eval+looks-like-one@twiggy.test']),
  );
  expect(left.map(({ id }) => id)).not.toContain(old.id);
  expect(await db.select({ userId: carts.userId }).from(carts)).toHaveLength(0);
  const cartsLeft = await db.select({ userId: carts.userId }).from(carts);
  expect(cartsLeft.map(({ userId }) => userId)).not.toContain(old.id);
  const me = await request(app).get('/api/me').auth(old.token, { type: 'bearer' });
  expect(me.status).toBe(401);
});

it('never deletes a user who can log in, even when asked by id', async () => {
  const [demo] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, DEMO_USER.email));
  if (!demo) throw new Error('The demo user is missing');
  expect(await deleteTestUsers(db, [demo.id])).toBe(0);
  expect(await deleteTestUsers(db, [])).toBe(0);
});
