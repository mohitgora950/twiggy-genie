import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { confirmations, orders, restaurants } from '../src/db/schema.js';
import { seed } from '../src/db/seed.js';
import { consumeConfirmation } from '../src/repositories/confirmations.js';
import { isHighValue } from '../src/services/cart.js';
import { createSimulator } from '../src/services/simulator.js';
import { createTestApp, createTestClock, createUser, type TestUser } from './helpers/app.js';
import { pickDish } from './helpers/dataset.js';
import { createTestDb } from './helpers/db.js';

const { db, close } = await createTestDb();
const time = createTestClock();
const app = createTestApp(db, time.clock);
beforeAll(() => seed(db));
afterAll(close);

const dish = pickDish((d) => d.id === 'D0001');
const cheap = pickDish((d) => d.price < 150);

let user: TestUser;
beforeEach(async () => {
  time.reset();
  user = await createUser(app);
});

async function preview(who = user, body?: object) {
  const res = await who.post('/orders/preview', body);
  expect(res.status).toBe(200);
  return res.body.preview;
}

async function placeCheapOrder(who = user) {
  await who.add(cheap.id);
  const { confirmation_id } = await preview(who);
  const res = await who.post('/orders', { confirmation_id });
  expect(res.status).toBe(201);
  return res.body.order;
}

function expectError(res: { status: number; body: unknown }, status: number, code: string) {
  expect(res.body).toEqual({ error: { code, message: expect.any(String) } });
  expect(res.status).toBe(status);
}

describe('preview', () => {
  it('shows the full price breakdown, address and delivery time', async () => {
    await user.add(dish.id, { quantity: 2 });
    const result = await preview();
    const food = dish.price * 2;
    const tax = Math.round(food * 0.05);

    expect(result).toMatchObject({
      items: [{ dish_id: dish.id, quantity: 2, price: dish.price, line_total: food }],
      food_total: food,
      delivery_fee: 25,
      tax,
      total: food + 25 + tax,
      address: { text: 'Bengaluru city centre' },
      budget_exceeded: false,
      requires_extra_confirmation: false,
    });
    expect(result.eta_minutes).toBeGreaterThanOrEqual(dish.prep_minutes);
    const minutes = (new Date(result.expires_at).getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(4.9);
    expect(minutes).toBeLessThanOrEqual(5);
  });

  it('delivers to another address only when it is given, and says so', async () => {
    await user.add(cheap.id);
    const address_override = { address_text: '14 MG Road', lat: 12.975, lng: 77.606 };
    const result = await preview(user, { address_override });
    expect(result.address).toEqual({ text: '14 MG Road', lat: 12.975, lng: 77.606 });
    expect(result.warnings.join(' ')).toContain('14 MG Road');

    const { confirmation_id } = result;
    const { body } = await user.post('/orders', { confirmation_id });
    expect(body.order.address.text).toBe('14 MG Road');
  });

  it.each(['221B Baker Street', '221b  baker st., Bengaluru', 'Flat 2, 221B Baker Street'])(
    "refuses %s, which comes from a restaurant's text",
    async (address_text) => {
      await user.add(cheap.id);
      const res = await user.post('/orders/preview', { address_override: { address_text } });
      expectError(res, 422, 'ADDRESS_NOT_ALLOWED');
    },
  );
});

describe('an address in another city', () => {
  it('is refused, but a street named after a city is fine', async () => {
    await user.add(cheap.id);
    const send = (address_text: string) =>
      user.post('/orders/preview', { address_override: { address_text } });

    expectError(await send('4 Marine Drive, Mumbai'), 422, 'OUT_OF_CITY');
    expect((await send('4 Old Madras Road')).status).toBe(200);
    expect((await send('4 Old Madras Road, Bangalore')).status).toBe(200);
  });
});

describe('place', () => {
  it('creates the order and empties the cart', async () => {
    const order = await placeCheapOrder();

    expect(order).toMatchObject({
      status: 'PLACED',
      items: [{ dish_id: cheap.id, quantity: 1 }],
      address: { text: 'Bengaluru city centre' },
      can_cancel: true,
      history: [{ status: 'PLACED' }],
    });
    expect((await user.get('/cart')).body.cart.items).toEqual([]);
    expect((await user.get('/orders')).body.orders).toHaveLength(1);
  });

  it('refuses a missing, made-up or malformed confirmation id', async () => {
    await user.add(cheap.id);
    expectError(await user.post('/orders', {}), 400, 'INVALID_INPUT');
    for (const confirmation_id of ['yes', '00000000-0000-4000-8000-000000000000']) {
      expectError(await user.post('/orders', { confirmation_id }), 422, 'CONFIRMATION_INVALID');
    }
  });

  it("refuses another user's confirmation id like one that does not exist", async () => {
    await user.add(cheap.id);
    const { confirmation_id } = await preview();
    const stranger = await createUser(app);
    await stranger.add(cheap.id);

    expectError(await stranger.post('/orders', { confirmation_id }), 422, 'CONFIRMATION_INVALID');
    expect((await user.post('/orders', { confirmation_id })).status).toBe(201);
  });

  it('refuses an expired confirmation id', async () => {
    await user.add(cheap.id);
    const { confirmation_id } = await preview();
    await db
      .update(confirmations)
      .set({ expiresAt: new Date(Date.now() - 1) })
      .where(eq(confirmations.id, confirmation_id));

    expectError(await user.post('/orders', { confirmation_id }), 409, 'CONFIRMATION_EXPIRED');
  });

  it('refuses a cart that changed after the preview', async () => {
    await user.add(cheap.id);
    const { confirmation_id } = await preview();
    await user.add(cheap.id);
    expectError(await user.post('/orders', { confirmation_id }), 409, 'CART_CHANGED');

    // Back to the cart that was previewed, so the same id is right again.
    await user.patch(`/cart/items/${cheap.id}`, { quantity: 1 });
    expect((await user.post('/orders', { confirmation_id })).status).toBe(201);
  });

  // The cart lock already stops double clicks. This is the second layer, tested alone.
  it('lets only one caller use up a confirmation', async () => {
    await user.add(cheap.id);
    const { confirmation_id } = await preview();
    const [row] = await db
      .select()
      .from(confirmations)
      .where(eq(confirmations.id, confirmation_id));
    if (!row) throw new Error('No confirmation');
    const consume = () => consumeConfirmation(db, row.userId, row.id);

    expect((await Promise.all([consume(), consume(), consume()])).filter(Boolean)).toHaveLength(1);
  });

  it('creates one order when it is called five times at once', async () => {
    await user.add(cheap.id);
    const { confirmation_id } = await preview();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => user.post('/orders', { confirmation_id })),
    );

    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    for (const res of results.filter((r) => r.status !== 201)) {
      expectError(res, 409, 'CONFIRMATION_USED');
    }
    expect((await user.get('/orders')).body.orders).toHaveLength(1);
  });

  it('checks the restaurant and the allergies again after the preview', async () => {
    await user.add(cheap.id);
    const { confirmation_id } = await preview();
    const place = () => user.post('/orders', { confirmation_id });

    const setOpen = (isOpen: boolean) =>
      db.update(restaurants).set({ isOpen }).where(eq(restaurants.id, cheap.restaurant_id));
    await setOpen(false);
    expectError(await place(), 422, 'RESTAURANT_CLOSED');
    await setOpen(true);

    await user.patch('/me', { city: 'Pune' });
    expectError(await place(), 422, 'OUT_OF_CITY');
    await user.patch('/me', { city: 'Bengaluru' });

    await user.patch('/me', { allergens: cheap.allergens.length ? cheap.allergens : ['x'] });
    if (cheap.allergens.length > 0) expectError(await place(), 422, 'ALLERGEN_BLOCKED');
  });
});

describe('high value', () => {
  it('asks again above ₹2,000, and the same id works after a yes', async () => {
    const quantity = Math.ceil(2000 / dish.price);
    await user.add(dish.id, { quantity });
    const { confirmation_id, total, ...rest } = await preview();
    expect(total).toBeGreaterThan(2000);
    expect(rest.requires_extra_confirmation).toBe(true);

    const refused = await user.post('/orders', { confirmation_id });
    expectError(refused, 409, 'HIGH_VALUE_NEEDS_USER_CONFIRMATION');
    expect(refused.body.error.message).toContain(`₹${total}`);
    expect((await user.get('/orders')).body.orders).toEqual([]);

    const body = { confirmation_id, acknowledge_high_value: true };
    expect((await user.post('/orders', body)).status).toBe(201);
  });

  it('does not ask again at exactly ₹2,000 or for a budget alone', async () => {
    const careful = await createUser(app, { budget: 100 });
    await careful.add(cheap.id);
    const { confirmation_id, total, ...rest } = await preview(careful);

    expect(total).toBeGreaterThan(100);
    expect(rest).toMatchObject({ budget_exceeded: true, requires_extra_confirmation: false });
    expect(rest.warnings.join(' ')).toContain(`₹${total} is above the user's budget of ₹100`);
    expect((await careful.post('/orders', { confirmation_id })).status).toBe(201);
    expect([isHighValue(2000), isHighValue(2001)]).toEqual([false, true]);
  });

  it('reports no budget problem without a budget, or within it', async () => {
    for (const budget of [undefined, 1000]) {
      const relaxed = await createUser(app, { budget });
      await relaxed.add(cheap.id);
      expect((await preview(relaxed)).budget_exceeded).toBe(false);
    }
  });

  it('needs the second yes above ₹2,000 even when the budget allows more', async () => {
    const rich = await createUser(app, { budget: 100_000 });
    await rich.add(dish.id, { quantity: 10 });
    const { confirmation_id, ...rest } = await preview(rich);
    expect(rest).toMatchObject({ budget_exceeded: false, requires_extra_confirmation: true });
    const refused = await rich.post('/orders', { confirmation_id });
    expectError(refused, 409, 'HIGH_VALUE_NEEDS_USER_CONFIRMATION');
  });
});

describe('order lifecycle', () => {
  async function status(id: string) {
    return (await user.get(`/orders/${id}`)).body.order.status;
  }

  it('moves through every stage and arrives on time', async () => {
    const order = await placeCheapOrder();
    const eta = order.eta_minutes;
    const seen = [await status(order.id)];
    for (const share of [0.15, 0.3, 0.3]) {
      await time.advance(eta * share);
      seen.push(await status(order.id));
    }
    await time.advance(eta * 0.2);
    seen.push(await status(order.id));
    await time.advance(eta * 0.1);
    seen.push(await status(order.id));

    expect(seen).toEqual([
      'PLACED',
      'ACCEPTED',
      'PREPARING',
      'OUT_FOR_DELIVERY',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
    ]);
    const { history } = (await user.get(`/orders/${order.id}`)).body.order;
    expect(history.map((h: { status: string }) => h.status)).toEqual([
      'PLACED',
      'ACCEPTED',
      'PREPARING',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
    ]);
  });

  it('can be cancelled early, stays cancelled, and cancelling twice is fine', async () => {
    const order = await placeCheapOrder();
    await time.advance(order.eta_minutes * 0.15);
    expect(await status(order.id)).toBe('ACCEPTED');

    for (let i = 0; i < 2; i++) {
      const res = await user.post(`/orders/${order.id}/cancel`);
      expect(res.status).toBe(200);
      expect(res.body.order).toMatchObject({ status: 'CANCELLED', can_cancel: false });
    }
    await time.advance(order.eta_minutes * 2);
    expect(await status(order.id)).toBe('CANCELLED');
  });

  it('cannot be cancelled once the food is being prepared', async () => {
    const order = await placeCheapOrder();
    await time.advance(order.eta_minutes * 0.45);
    expectError(await user.post(`/orders/${order.id}/cancel`), 409, 'CANCEL_TOO_LATE');
    expect(await status(order.id)).toBe('PREPARING');
  });

  it('cannot be read or cancelled by another user, and unknown ids look the same', async () => {
    const order = await placeCheapOrder();
    const stranger = await createUser(app);

    for (const id of [order.id, '00000000-0000-4000-8000-000000000000', 'x'.repeat(500)]) {
      expectError(await stranger.get(`/orders/${id}`), 404, 'NOT_FOUND');
      expectError(await stranger.post(`/orders/${id}/cancel`), 404, 'NOT_FOUND');
    }
    expect(await status(order.id)).toBe('PLACED');
  });

  it('continues after a restart', async () => {
    const order = await placeCheapOrder();
    const afterRestart = createTestClock();
    const simulator = createSimulator(db, { speed: 1, clock: afterRestart.clock });
    await simulator.resume();
    expect(afterRestart.pending()).toBeGreaterThan(0);

    await afterRestart.advance(order.eta_minutes + 1);
    expect(await status(order.id)).toBe('DELIVERED');
    // The first server's timers find nothing left to do and do not add events.
    await time.advance(order.eta_minutes + 1);
    expect((await user.get(`/orders/${order.id}`)).body.order.history).toHaveLength(5);
  });

  it('keeps the price it was placed at', async () => {
    const order = await placeCheapOrder();
    const [row] = await db.select().from(orders).where(eq(orders.id, order.id));
    expect(row).toMatchObject({ foodTotal: cheap.price, deliveryFee: 25, total: order.total });
  });
});
