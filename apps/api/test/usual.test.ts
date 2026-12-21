import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { restaurants } from '../src/db/schema.js';
import { seed } from '../src/db/seed.js';
import { createTestApp, createUser, type TestUser } from './helpers/app.js';
import { pickDish, restaurantOf } from './helpers/dataset.js';
import { createTestDb } from './helpers/db.js';

const { db, close } = await createTestDb();
const app = createTestApp(db);
beforeAll(() => seed(db));
afterAll(close);

const dosa = pickDish((d) => d.id === 'D0001');
const side = pickDish((d) => d.restaurant_id === dosa.restaurant_id && d.id !== dosa.id);
const cheesy = pickDish((d) => d.allergens.includes('dairy') && d.veg_type === 'veg');

let user: TestUser;
beforeEach(async () => {
  user = await createUser(app);
});

async function order(...items: [id: string, quantity: number][]) {
  for (const [id, quantity] of items) await user.add(id, { quantity, replace_cart: true });
  const { confirmation_id } = (await user.post('/orders/preview')).body.preview;
  const res = await user.post('/orders', { confirmation_id, acknowledge_high_value: true });
  expect(res.status).toBe(201);
  return res.body.order as { id: string };
}
const usual = async () => (await user.get('/orders/usual')).body.usual;

describe('the usual order', () => {
  it('is empty for a new user, and needs a login', async () => {
    expect((await user.get('/orders/usual')).body).toEqual({ usual: null });
    expect((await request(app).get('/api/orders/usual')).status).toBe(401);
  });

  it('is the last meal after one order', async () => {
    await order([dosa.id, 2]);
    expect(await usual()).toEqual({
      restaurant: { id: dosa.restaurant_id, name: restaurantOf(dosa).name },
      items: [{ dish_id: dosa.id, name: dosa.name, price: dosa.price, quantity: 2 }],
      times_ordered: 1,
      was_last_order: true,
    });
  });

  it('is the most frequent meal, with the latest quantities', async () => {
    await order([dosa.id, 1], [side.id, 1]);
    await order([side.id, 3], [dosa.id, 1]);
    await order([cheesy.id, 1]);
    const found = await usual();
    expect(found).toMatchObject({ times_ordered: 2, was_last_order: false });
    expect(found.items).toHaveLength(2);
    expect(found.items).toContainEqual(expect.objectContaining({ dish_id: side.id, quantity: 3 }));
  });

  it('prefers the newest meal when all were ordered once', async () => {
    await order([dosa.id, 1]);
    await order([cheesy.id, 1]);
    expect((await usual()).items[0].dish_id).toBe(cheesy.id);
  });

  it('forgets cancelled orders', async () => {
    const { id } = await order([dosa.id, 1]);
    await user.post(`/orders/${id}/cancel`);
    expect(await usual()).toBeNull();
  });

  it('never suggests what is no longer safe, open or in the city', async () => {
    await order([dosa.id, 1]);
    await order([cheesy.id, 1]);
    await order([cheesy.id, 1]);
    await user.patch('/me', { allergens: ['dairy'] });
    expect((await usual()).items[0].dish_id).toBe(dosa.id);

    await user.patch('/me', { allergens: [] });
    await user.post('/cart/allergens', { text: 'I am allergic to milk now' });
    expect((await usual()).items[0].dish_id).toBe(dosa.id);

    await user.delete('/cart/allergens');
    const close = (isOpen: boolean) =>
      db.update(restaurants).set({ isOpen }).where(eq(restaurants.id, cheesy.restaurant_id));
    await close(false);
    expect((await usual()).items[0].dish_id).toBe(dosa.id);
    await close(true);
    expect((await usual()).items[0].dish_id).toBe(cheesy.id);

    await user.patch('/me', { city: 'Pune' });
    expect(await usual()).toBeNull();
  });

  it('belongs to one user', async () => {
    await order([dosa.id, 1]);
    user = await createUser(app);
    expect(await usual()).toBeNull();
  });
});
