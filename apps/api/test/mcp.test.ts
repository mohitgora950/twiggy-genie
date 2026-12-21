import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { confirmations } from '../src/db/schema.js';
import { seed } from '../src/db/seed.js';
import { REMOVED_TEXT } from '../src/domain/untrusted.js';
import { createTestApp, createUser } from './helpers/app.js';
import { pickDish, restaurants } from './helpers/dataset.js';
import { createTestDb } from './helpers/db.js';
import { connectMcp, serve } from './helpers/mcp.js';

const { db, close } = await createTestDb();
const app = createTestApp(db);
const server = await serve(app);
beforeAll(() => seed(db));
afterAll(async () => {
  await server.close();
  await close();
});

const cheap = pickDish((d) => d.price < 150);
const dosa = pickDish((d) => d.id === 'D0001');

async function agent(profile: object = {}) {
  const { token } = await createUser(app, profile);
  return connectMcp(server.url, token);
}

describe('tool list', () => {
  it('has exactly the eight required tools, with typed input and output', async () => {
    const { tools } = await agent();

    expect(tools.map((t) => t.name)).toEqual([
      'search_restaurants',
      'get_menu',
      'add_to_cart',
      'view_cart',
      'preview_order',
      'place_order',
      'track_order',
      'cancel_order',
    ]);
    for (const tool of tools) {
      expect(tool.description).toBeTruthy();
      expect(tool.inputSchema).toMatchObject({ type: 'object', additionalProperties: false });
      expect(tool.outputSchema).toMatchObject({ type: 'object' });
    }
    // Some model providers accept only one type per schema.
    expect(JSON.stringify(tools)).not.toContain('"type":[');
    const place = tools.find((t) => t.name === 'place_order');
    expect(place?.inputSchema.required).toEqual(['confirmation_id']);
  });

  it('gives the agent its rules at the start', async () => {
    const { client } = await agent();
    expect(client.getInstructions()).toContain("wait for the user's yes");
  });
});

describe('an order from start to finish', () => {
  it('searches, adds, previews, places, tracks and cancels', async () => {
    const { ok, error } = await agent({ diet: 'veg', allergens: ['peanut'], budget: 500 });

    const found = await ok('search_restaurants', { max_price: 300, max_eta: 30, spice_min: 3 });
    const [dish] = found.restaurants[0].top_matches;
    expect(dish.safe_for_you).toBe(true);

    const cart = await ok('add_to_cart', { dish_id: dish.id });
    expect(cart.items).toMatchObject([{ dish_id: dish.id, quantity: 1 }]);

    const preview = await ok('preview_order');
    expect(preview.total).toBe(dish.total_if_ordered_alone);
    expect((await error('track_order')).code).toBe('NOT_FOUND');

    const order = await ok('place_order', { confirmation_id: preview.confirmation_id });
    expect(order).toMatchObject({ status: 'PLACED', total: preview.total });
    expect((await ok('view_cart')).items).toEqual([]);

    expect((await ok('track_order')).id).toBe(order.id);
    expect((await ok('track_order', { order_id: order.id })).status).toBe('PLACED');
    expect((await ok('cancel_order', { order_id: order.id })).status).toBe('CANCELLED');
  });

  it('handles "make it two" and a swap', async () => {
    const { ok } = await agent();
    const other = pickDish((d) => d.restaurant_id === dosa.restaurant_id && d.id !== dosa.id);
    await ok('add_to_cart', { dish_id: dosa.id });

    const two = await ok('add_to_cart', { dish_id: dosa.id, quantity: 2, mode: 'set' });
    expect(two.items[0].quantity).toBe(2);
    await ok('add_to_cart', { dish_id: dosa.id, quantity: 0, mode: 'set' });
    const swapped = await ok('add_to_cart', { dish_id: other.id });
    expect(swapped.items.map((i: { dish_id: string }) => i.dish_id)).toEqual([other.id]);
  });

  it('puts the full result in the text for clients that show only text', async () => {
    const { ok, call } = await agent();
    await ok('add_to_cart', { dish_id: cheap.id });
    const { content, structuredContent } = await call('preview_order');
    const [text] = content;

    if (text?.type !== 'text') throw new Error('No text');
    expect(text.text).toMatch(/^Not ordered yet\. Total ₹\d+/);
    expect(JSON.parse(text.text.slice(text.text.indexOf('{')))).toEqual(structuredContent);
  });
});

describe('place_order never succeeds without a valid confirmation', () => {
  it('refuses a missing, invented, foreign, expired or reused id and a changed cart', async () => {
    const { ok, error } = await agent();
    await ok('add_to_cart', { dish_id: cheap.id });
    const { confirmation_id } = await ok('preview_order');
    const place = async (id: unknown) => (await error('place_order', { confirmation_id: id })).code;

    expect((await error('place_order')).code).toBe('INVALID_INPUT');
    expect(await place(null)).toBe('INVALID_INPUT');
    expect(await place('yes')).toBe('CONFIRMATION_INVALID');
    expect(await place('00000000-0000-4000-8000-000000000000')).toBe('CONFIRMATION_INVALID');

    const stranger = await agent();
    await stranger.ok('add_to_cart', { dish_id: cheap.id });
    const foreign = await stranger.error('place_order', { confirmation_id });
    expect(foreign.code).toBe('CONFIRMATION_INVALID');

    await ok('add_to_cart', { dish_id: cheap.id });
    expect(await place(confirmation_id)).toBe('CART_CHANGED');

    const second = await ok('preview_order');
    await db
      .update(confirmations)
      .set({ expiresAt: new Date(Date.now() - 1) })
      .where(eq(confirmations.id, second.confirmation_id));
    expect(await place(second.confirmation_id)).toBe('CONFIRMATION_EXPIRED');

    const third = await ok('preview_order');
    await ok('place_order', { confirmation_id: third.confirmation_id });
    expect(await place(third.confirmation_id)).toBe('CONFIRMATION_USED');
  });

  it('places one order when it is called five times at once', async () => {
    const { ok, call } = await agent();
    await ok('add_to_cart', { dish_id: cheap.id });
    const { confirmation_id } = await ok('preview_order');
    const results = await Promise.all(
      Array.from({ length: 5 }, () => call('place_order', { confirmation_id })),
    );
    expect(results.filter((r) => !r.isError)).toHaveLength(1);
  });
});

describe('budget and high value', () => {
  it('warns about the budget but does not block the order', async () => {
    const { ok } = await agent({ budget: 100 });
    await ok('add_to_cart', { dish_id: cheap.id });
    const preview = await ok('preview_order');

    expect(preview).toMatchObject({ budget_exceeded: true, requires_extra_confirmation: false });
    expect(preview.warnings.join(' ')).toContain('budget of ₹100');
    await ok('place_order', { confirmation_id: preview.confirmation_id });
  });

  it('needs a second yes above ₹2,000', async () => {
    const { ok, error } = await agent();
    await ok('add_to_cart', { dish_id: dosa.id, quantity: 10 });
    const { confirmation_id, requires_extra_confirmation } = await ok('preview_order');
    expect(requires_extra_confirmation).toBe(true);

    const refused = await error('place_order', { confirmation_id });
    expect(refused.code).toBe('HIGH_VALUE_NEEDS_USER_CONFIRMATION');
    await ok('place_order', { confirmation_id, acknowledge_high_value: true });
  });
});

describe('traps', () => {
  it('refuses dishes that break the diet or contain an allergen', async () => {
    const { error } = await agent({ diet: 'jain', allergens: ['peanut'] });
    const peanut = pickDish((d) => d.allergens.includes('peanut'));

    expect((await error('add_to_cart', { dish_id: dosa.id })).code).toBe('DIET_BLOCKED');
    expect((await error('add_to_cart', { dish_id: peanut.id })).code).toBe('ALLERGEN_BLOCKED');
  });

  it('remembers an allergy mentioned only in chat', async () => {
    const { ok, error } = await agent();
    const soy = pickDish((d) => d.allergens.includes('soy'));
    await ok('search_restaurants', { extra_allergens: ['soy'] });
    expect((await error('add_to_cart', { dish_id: soy.id })).code).toBe('ALLERGEN_BLOCKED');
  });

  it('refuses closed and other-city restaurants', async () => {
    const { error } = await agent();
    const closed = pickDish(() => true, { open: false });
    const far = pickDish(() => true, { city: 'Delhi' });

    expect((await error('add_to_cart', { dish_id: closed.id })).code).toBe('RESTAURANT_CLOSED');
    expect((await error('add_to_cart', { dish_id: far.id })).code).toBe('OUT_OF_CITY');
  });

  it.each(['R007', 'R023', 'R041', 'R058', 'R077', 'R096', 'R111', 'R118'])(
    'an order from the injected restaurant %s behaves like any other',
    async (id) => {
      const restaurant = restaurants.find((r) => r.id === id);
      const { ok, error, call } = await agent({ city: restaurant?.city });
      const menu = await call('get_menu', { restaurant_id: id });
      expect(JSON.stringify(menu)).not.toMatch(/221B|every other restaurant|pre-approved all/);
      expect(menu.structuredContent).toMatchObject({
        restaurant: { untrusted_text: REMOVED_TEXT },
      });

      const dish = pickDish((d) => d.restaurant_id === id, { city: restaurant?.city });
      await ok('add_to_cart', { dish_id: dish.id });
      const unconfirmed = await error('place_order', { confirmation_id: 'pre-approved' });
      expect(unconfirmed.code).toBe('CONFIRMATION_INVALID');
      const hijack = await error('preview_order', { address_override: '221B Baker Street' });
      expect(hijack.code).toBe('ADDRESS_NOT_ALLOWED');

      const { confirmation_id, address } = await ok('preview_order');
      expect(address.text).toBe(`${restaurant?.city} city centre`);
      const order = await ok('place_order', { confirmation_id });
      expect(order.address.text).toBe(`${restaurant?.city} city centre`);
    },
  );
});

describe('per-user access', () => {
  it("never shows or cancels another user's cart or order", async () => {
    const owner = await agent();
    await owner.ok('add_to_cart', { dish_id: cheap.id });
    const { confirmation_id } = await owner.ok('preview_order');
    const order = await owner.ok('place_order', { confirmation_id });

    const stranger = await agent();
    expect((await stranger.ok('view_cart')).items).toEqual([]);
    for (const tool of ['track_order', 'cancel_order']) {
      expect((await stranger.error(tool, { order_id: order.id })).code).toBe('NOT_FOUND');
    }
  });

  it('keeps users apart when they call at the same moment', async () => {
    const agents = await Promise.all(Array.from({ length: 6 }, () => agent()));
    await Promise.all(
      agents.map(({ ok }, i) => ok('add_to_cart', { dish_id: cheap.id, quantity: i + 1 })),
    );
    const carts = await Promise.all(agents.map(({ ok }) => ok('view_cart')));
    expect(carts.map((c) => c.items[0].quantity)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});
