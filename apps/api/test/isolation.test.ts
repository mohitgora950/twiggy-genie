import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from './helpers/app.js';
import { cartItems, carts, dishes, orders, restaurants } from '../src/db/schema.js';
import { createTestDb } from './helpers/db.js';

const { db, close } = await createTestDb();
const app = createTestApp(db);
afterAll(close);

async function newUser(): Promise<{ id: string; token: string }> {
  const { body } = await request(app)
    .post('/api/eval/token')
    .send({ diet: 'veg', allergens: [], city: 'Bengaluru' });
  const me = await request(app).get('/api/me').auth(body.token, { type: 'bearer' });
  return { id: me.body.user.id, token: body.token };
}

let owner: { id: string; token: string };
let stranger: { id: string; token: string };
let cartPath: string;
let orderPath: string;

beforeAll(async () => {
  owner = await newUser();
  stranger = await newUser();

  await db.insert(restaurants).values({
    id: 'R001',
    name: 'Chaat Hub 1',
    city: 'Bengaluru',
    cuisine: 'South Indian',
    description: '',
    lat: 13,
    lng: 77.6,
    rating: 4.7,
    openHours: '10:00-23:00',
    isOpen: true,
    priceBand: 2,
  });
  await db.insert(dishes).values({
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
  const [cart] = await db
    .insert(carts)
    .values({ userId: owner.id, restaurantId: 'R001' })
    .returning();
  if (!cart) throw new Error('cart was not created');
  await db.insert(cartItems).values({ cartId: cart.id, dishId: 'D0001', quantity: 2 });
  const [order] = await db
    .insert(orders)
    .values({
      userId: owner.id,
      restaurantId: 'R001',
      items: [{ dish_id: 'D0001', name: 'Mysore Masala Dosa', price: 343, quantity: 2 }],
      foodTotal: 686,
      deliveryFee: 25,
      tax: 34,
      total: 745,
      address: { text: 'Bengaluru city centre', lat: 12.9716, lng: 77.5946 },
      etaMinutes: 20,
    })
    .returning();
  if (!order) throw new Error('order was not created');
  cartPath = `/api/carts/${cart.id}`;
  orderPath = `/api/orders/${order.id}`;
});

function get(path: string, token: string) {
  return request(app).get(path).auth(token, { type: 'bearer' });
}

describe('per-user isolation', () => {
  it('lets the owner read their cart and order', async () => {
    const cart = await get(cartPath, owner.token);
    expect(cart.status).toBe(200);
    expect(cart.body.cart.items).toMatchObject([
      { dish_id: 'D0001', name: 'Mysore Masala Dosa', price: 343, quantity: 2 },
    ]);

    const order = await get(orderPath, owner.token);
    expect(order.status).toBe(200);
    expect(order.body.order).toMatchObject({ status: 'PLACED', total: 745 });
  });

  it("answers another user's ids exactly like ids that do not exist", async () => {
    for (const path of [cartPath, orderPath]) {
      const theirs = await get(path, stranger.token);
      const unknown = await get(path.replace(/[^/]+$/, randomUUID()), stranger.token);

      expect(theirs.status).toBe(404);
      expect(theirs.body).toEqual(unknown.body);
    }
  });

  it('answers a malformed id with 404 and a missing token with 401', async () => {
    expect((await get('/api/orders/not-an-id', owner.token)).status).toBe(404);
    expect((await get('/api/carts/not-an-id', owner.token)).status).toBe(404);
    expect((await request(app).get(cartPath)).status).toBe(401);
    expect((await request(app).get(orderPath)).status).toBe(401);
  });
});
