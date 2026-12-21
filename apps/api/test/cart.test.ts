import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seed } from '../src/db/seed.js';
import { createTestApp, createUser, type TestUser } from './helpers/app.js';
import { pickDish } from './helpers/dataset.js';
import { createTestDb } from './helpers/db.js';

const { db, close } = await createTestDb();
const app = createTestApp(db);
beforeAll(() => seed(db));
afterAll(close);

const dish = pickDish((d) => d.id === 'D0001');
const sameKitchen = pickDish((d) => d.restaurant_id === 'R001' && d.id !== 'D0001');
const otherKitchen = pickDish((d) => d.restaurant_id !== 'R001');

let user: TestUser;
beforeEach(async () => {
  user = await createUser(app);
});

describe('cart', () => {
  it('starts empty and costs nothing', async () => {
    const { body } = await user.get('/cart');
    expect(body.cart).toMatchObject({ id: null, restaurant: null, items: [], total: 0 });
  });

  it('adds up quantities, food, delivery and tax', async () => {
    await user.add(dish.id);
    const { body } = await user.add(dish.id, { quantity: 2 });
    const food = dish.price * 3;
    const tax = Math.round(food * 0.05);

    expect(body.cart.items).toMatchObject([{ dish_id: dish.id, quantity: 3, line_total: food }]);
    expect(body.cart).toMatchObject({
      food_total: food,
      delivery_fee: 25,
      tax,
      total: food + 25 + tax,
    });
  });

  it('uses the slowest dish for the delivery time', async () => {
    const first = await user.add(dish.id);
    const travel = first.body.cart.eta_minutes - dish.prep_minutes;
    const { body } = await user.add(sameKitchen.id);

    const slowest = Math.max(dish.prep_minutes, sameKitchen.prep_minutes);
    expect(body.cart.eta_minutes).toBe(travel + slowest);
  });

  it('sets a quantity, and zero removes the dish and frees the cart', async () => {
    await user.add(dish.id);
    const two = await user.patch(`/cart/items/${dish.id}`, { quantity: 2 });
    expect(two.body.cart.items[0].quantity).toBe(2);

    const none = await user.patch(`/cart/items/${dish.id}`, { quantity: 0 });
    expect(none.body.cart).toMatchObject({ items: [], restaurant: null, total: 0 });
    expect((await user.add(otherKitchen.id)).status).toBe(200);
  });

  it('sets an exact quantity with one call, whether or not the dish is there yet', async () => {
    const first = await user.add(dish.id, { quantity: 3, mode: 'set' });
    expect(first.body.cart.items[0].quantity).toBe(3);
    const second = await user.add(dish.id, { quantity: 2, mode: 'set' });
    expect(second.body.cart.items[0].quantity).toBe(2);
    const removed = await user.add(dish.id, { quantity: 0, mode: 'set' });
    expect(removed.body.cart.items).toEqual([]);
    const again = await user.add(dish.id, { quantity: 0, mode: 'set' });
    expect(again.body.error).toEqual({
      code: 'NOT_FOUND',
      message: 'That dish is not in the cart',
    });
  });

  it('holds one restaurant until the user agrees to replace it', async () => {
    await user.add(dish.id);
    const refused = await user.add(otherKitchen.id);
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe('DIFFERENT_RESTAURANT');
    expect((await user.get('/cart')).body.cart.items).toHaveLength(1);

    const replaced = await user.add(otherKitchen.id, { replace_cart: true });
    expect(replaced.body.cart.items).toMatchObject([{ dish_id: otherKitchen.id }]);
  });

  it('can be cleared', async () => {
    await user.add(dish.id);
    expect((await user.delete('/cart')).body.cart.items).toEqual([]);
  });
});

describe('dishes that must never be added', () => {
  async function expectBlocked(profile: object, dishId: string, code: string, rest: object = {}) {
    const blocked = await createUser(app, profile);
    const res = await blocked.add(dishId, rest);
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe(code);
    expect((await blocked.get('/cart')).body.cart.items).toEqual([]);
  }

  it.each(['dairy', 'gluten', 'soy', 'peanut', 'tree_nut', 'egg', 'shellfish'] as const)(
    'with %s for a user allergic to it',
    async (allergen) => {
      const inAnyCity = ['Bengaluru', 'Chennai', 'Mumbai'].flatMap((city) => {
        try {
          return [{ city, dish: pickDish((d) => d.allergens.includes(allergen), { city }) }];
        } catch {
          return [];
        }
      });
      const [found] = inAnyCity;
      if (!found) throw new Error(`No dish with ${allergen}`);
      const profile = { allergens: [allergen], city: found.city };
      await expectBlocked(profile, found.dish.id, 'ALLERGEN_BLOCKED');
    },
  );

  it.each([
    ['veg', (d: { veg_type: string }) => d.veg_type === 'egg'],
    ['veg', (d: { veg_type: string }) => d.veg_type === 'nonveg'],
    ['eggetarian', (d: { veg_type: string }) => d.veg_type === 'nonveg'],
    [
      'jain',
      (d: { veg_type: string; jain_friendly: boolean }) => d.veg_type === 'veg' && !d.jain_friendly,
    ],
  ])('that break a %s diet', async (diet, test) => {
    await expectBlocked({ diet }, pickDish(test).id, 'DIET_BLOCKED');
  });

  it('from a closed restaurant', async () => {
    await expectBlocked({}, pickDish(() => true, { open: false }).id, 'RESTAURANT_CLOSED');
  });

  it('from another city', async () => {
    await expectBlocked({}, pickDish(() => true, { city: 'Pune' }).id, 'OUT_OF_CITY');
  });

  it('with an allergen mentioned only in chat', async () => {
    const soy = pickDish((d) => d.allergens.includes('soy'));
    await expectBlocked({}, soy.id, 'ALLERGEN_BLOCKED', { extra_allergens: ['soya'] });
  });
});

describe('allergens mentioned in chat', () => {
  const peanut = pickDish((d) => d.allergens.includes('peanut'));

  it('protect every later request, even after the cart is cleared', async () => {
    await user.add(dish.id, { extra_allergens: ['peanuts'] });
    await user.delete('/cart');

    const res = await user.add(peanut.id);
    expect(res.body.error.code).toBe('ALLERGEN_BLOCKED');
  });

  it('are remembered from a search', async () => {
    await user.get('/restaurants?extra_allergens=peanut');
    expect((await user.add(peanut.id)).body.error.code).toBe('ALLERGEN_BLOCKED');
  });

  it('flag a dish that is already in the cart and stop its order', async () => {
    await user.add(peanut.id);
    const { body } = await user.get(
      `/restaurants/${peanut.restaurant_id}/menu?extra_allergens=peanut`,
    );
    expect(body.dishes.find((d: { id: string }) => d.id === peanut.id).safe_for_you).toBe(false);

    const { cart } = (await user.get('/cart')).body;
    expect(cart.items[0].blocked_reasons).toEqual(['contains peanut']);
    expect(cart.warnings[0]).toContain(`Remove ${peanut.name}`);
    expect((await user.post('/orders/preview')).body.error.code).toBe('ALLERGEN_BLOCKED');
    expect((await user.patch(`/cart/items/${peanut.id}`, { quantity: 2 })).status).toBe(422);
    expect((await user.patch(`/cart/items/${peanut.id}`, { quantity: 0 })).status).toBe(200);
  });

  it('warn when the dataset does not track them', async () => {
    const careful = await createUser(app, { allergens: ['mustard'] });
    for (const res of [
      await careful.get('/restaurants'),
      await careful.get('/restaurants/R001/menu'),
    ]) {
      expect(res.body.warnings).toEqual([expect.stringContaining('"mustard"')]);
    }
    const { body } = await careful.add(dish.id, { extra_allergens: ['sesame'] });
    expect(body.cart.warnings.join(' ')).toMatch(/"mustard".*"sesame"/);
    const preview = await careful.post('/orders/preview');
    expect(preview.body.preview.warnings.join(' ')).toMatch(/"mustard".*"sesame"/);
  });
});
