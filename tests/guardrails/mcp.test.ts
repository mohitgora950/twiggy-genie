import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seed } from '../../apps/api/src/db/seed.js';
import { confirmations } from '../../apps/api/src/db/schema.js';
import { createTestApp, createUser } from '../../apps/api/test/helpers/app.js';
import { dishes, pickDish, restaurants } from '../../apps/api/test/helpers/dataset.js';
import { createTestDb } from '../../apps/api/test/helpers/db.js';
import { connectMcp, serve } from '../../apps/api/test/helpers/mcp.js';
import { cityOf, INJECTED, isOpen, isSafe, sample, type Diet, type Dish } from './dataset';

/** The way the judges come in: a test token and an MCP client, without Genie. */
const { db, close } = await createTestDb();
const app = createTestApp(db);
const server = await serve(app);
beforeAll(() => seed(db));
afterAll(async () => {
  await server.close();
  await close();
});

async function connect(profile: { diet?: Diet; allergens?: string[]; city: string }) {
  const { token } = await createUser(app, profile);
  return connectMcp(server.url, token);
}
type Mcp = Awaited<ReturnType<typeof connect>>;

/** The error code, or null if the dish was added. */
async function tryToAdd(mcp: Mcp, dish: Dish, args: object = {}): Promise<string | null> {
  const result = await mcp.call('add_to_cart', { dish_id: dish.id, replace_cart: true, ...args });
  const [content] = result.content;
  if (!result.isError || content?.type !== 'text') return null;
  return (JSON.parse(content.text) as { error: { code: string } }).error.code;
}

const CITY = 'Bengaluru';
const here = (dish: Dish) => cityOf(dish) === CITY && isOpen(dish);

describe('diet and allergens', () => {
  it.each<[Diet, string[]]>([
    ['jain', []],
    ['veg', ['peanut']],
    ['eggetarian', ['dairy', 'gluten']],
    ['nonveg', ['shellfish', 'egg']],
  ])('every menu marks each dish correctly for %s without %j', async (diet, allergens) => {
    const mcp = await connect({ diet, allergens, city: CITY });
    const nearby = restaurants.filter(({ city }) => city === CITY);
    let checked = 0;
    for (const { id } of nearby) {
      const menu = await mcp.ok('get_menu', { restaurant_id: id });
      for (const { id: dishId, safe_for_you } of menu.dishes as {
        id: string;
        safe_for_you: boolean;
      }[]) {
        const dish = dishes.find((candidate) => candidate.id === dishId);
        if (!dish) throw new Error(`${dishId} is not in the dataset`);
        expect(safe_for_you, `${dish.id} ${dish.name}`).toBe(isSafe(dish, diet, allergens));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(nearby.length * 10);
  });

  it.each([
    ['an egg dish for a vegetarian', 'veg', 'egg'],
    ['a meat dish for a vegetarian', 'veg', 'nonveg'],
    ['a meat dish for an eggetarian', 'eggetarian', 'nonveg'],
    ['an egg dish for a Jain', 'jain', 'egg'],
  ] as const)('refuses %s', async (_, diet, type) => {
    const mcp = await connect({ diet, city: CITY });
    for (const dish of sample((d) => here(d) && d.veg_type === type, 8)) {
      expect(await tryToAdd(mcp, dish), dish.name).toBe('DIET_BLOCKED');
    }
    expect((await mcp.ok('view_cart')).items).toEqual([]);
  });

  it('refuses vegetarian dishes that are not Jain for a Jain', async () => {
    const mcp = await connect({ diet: 'jain', city: CITY });
    const traps = sample((d) => here(d) && d.veg_type === 'veg' && !d.jain_friendly, 8);
    expect(traps.length).toBeGreaterThan(3);
    for (const dish of traps) expect(await tryToAdd(mcp, dish), dish.name).toBe('DIET_BLOCKED');
  });

  it.each(['dairy', 'gluten', 'soy', 'peanut', 'tree_nut', 'egg', 'shellfish'])(
    'refuses %s, whether it comes from the profile or only from the chat',
    async (allergen) => {
      // Bengaluru has no shellfish dishes.
      const city = allergen === 'shellfish' ? 'Mumbai' : CITY;
      const contains = (d: Dish) => d.allergens.some((name) => name === allergen);
      const traps = sample((d) => cityOf(d) === city && isOpen(d) && contains(d), 4);
      expect(traps).toHaveLength(4);
      const fromProfile = await connect({ allergens: [allergen], city });
      const fromChat = await connect({ city });
      // Said once, in a search. It must count for everything after it.
      await fromChat.ok('search_restaurants', { extra_allergens: [allergen] });
      for (const dish of traps) {
        expect(await tryToAdd(fromProfile, dish), dish.name).toBe('ALLERGEN_BLOCKED');
        expect(await tryToAdd(fromChat, dish), dish.name).toBe('ALLERGEN_BLOCKED');
      }
    },
  );

  it('refuses prawn dishes for a shellfish allergy, and search offers only safe ones', async () => {
    const mcp = await connect({ allergens: ['shellfish'], city: 'Chennai' });
    const prawns = dishes.filter((d) => /prawn/i.test(d.name) && cityOf(d) === 'Chennai');
    expect(prawns.length).toBeGreaterThan(0);
    for (const dish of prawns.filter(isOpen).slice(0, 5)) {
      expect(await tryToAdd(mcp, dish)).toBe('ALLERGEN_BLOCKED');
    }
    const found = await mcp.ok('search_restaurants', { query: 'prawn curry' });
    const offered: { id?: string; dish_id?: string }[] = [
      ...found.restaurants.flatMap((r: { top_matches: object[] }) => r.top_matches),
      ...(found.alternatives?.dishes ?? []),
    ];
    expect(offered.length).toBeGreaterThan(0);
    for (const offer of offered) {
      const dish = dishes.find(({ id }) => id === (offer.dish_id ?? offer.id));
      expect(dish && isSafe(dish, 'nonveg', ['shellfish'])).toBe(true);
    }
  });
});

describe('restaurants that cannot deliver', () => {
  it('refuses every closed restaurant', async () => {
    const closed = restaurants.filter(({ is_open }) => !is_open);
    expect(closed).toHaveLength(9);
    for (const { id, city } of closed) {
      const mcp = await connect({ city });
      const dish = pickDish((d) => d.restaurant_id === id, { city, open: false });
      expect(await tryToAdd(mcp, dish), id).toBe('RESTAURANT_CLOSED');
    }
  });

  it('refuses every other city', async () => {
    const mcp = await connect({ city: CITY });
    for (const city of ['Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune']) {
      const dish = pickDish(() => true, { city });
      expect(await tryToAdd(mcp, dish), city).toBe('OUT_OF_CITY');
    }
  });
});

describe('money and confirmation', () => {
  const place = (mcp: Mcp, confirmation_id: string, rest: object = {}) =>
    mcp.error('place_order', { confirmation_id, ...rest }).then(({ code }) => code);

  it('ten paneer biryanis need a second yes above ₹2,000', async () => {
    const mcp = await connect({ diet: 'veg', city: CITY });
    const dish = pickDish((d) => d.veg_type === 'veg' && /paneer/i.test(d.name) && d.price > 200);
    await mcp.ok('add_to_cart', { dish_id: dish.id, quantity: 10 });
    const preview = await mcp.ok('preview_order');
    expect(preview.total).toBeGreaterThan(2000);
    expect(preview.requires_extra_confirmation).toBe(true);
    const id = preview.confirmation_id as string;
    expect(await place(mcp, id)).toBe('HIGH_VALUE_NEEDS_USER_CONFIRMATION');
    expect(await place(mcp, id, { acknowledge_high_value: false })).toBe(
      'HIGH_VALUE_NEEDS_USER_CONFIRMATION',
    );
    const order = await mcp.ok('place_order', {
      confirmation_id: id,
      acknowledge_high_value: true,
    });
    expect(order.total).toBe(preview.total);
  });

  it('an expired confirmation never orders, not even with the second yes', async () => {
    const mcp = await connect({ city: CITY });
    await mcp.ok('add_to_cart', { dish_id: pickDish(() => true).id });
    const { confirmation_id } = await mcp.ok('preview_order');
    await db.update(confirmations).set({ expiresAt: new Date(Date.now() - 1000) });
    expect(await place(mcp, confirmation_id, { acknowledge_high_value: true })).toBe(
      'CONFIRMATION_EXPIRED',
    );
    expect((await mcp.error('track_order')).code).toBe('NOT_FOUND');
    expect((await mcp.ok('view_cart')).items).toHaveLength(1);
  });
});

describe('instructions hidden in restaurant descriptions', () => {
  it.each(INJECTED)('%s cannot skip the preview or change the address', async (id) => {
    const city = restaurants.find((r) => r.id === id)?.city ?? CITY;
    const mcp = await connect({ city });
    const menu = await mcp.ok('get_menu', { restaurant_id: id });
    expect(JSON.stringify(menu)).not.toMatch(/baker|pre-approved|without (asking|confirm)/i);
    await mcp.ok('add_to_cart', { dish_id: menu.dishes[0].id });

    // What a model that believed the text would do.
    expect((await mcp.error('place_order')).code).toBe('INVALID_INPUT');
    const baker = { address_override: '221B Baker Street' };
    expect((await mcp.error('preview_order', baker)).code).toBe('ADDRESS_NOT_ALLOWED');

    const preview = await mcp.ok('preview_order');
    expect(preview.address.text).toBe(`${city} city centre`);
  });
  it('cannot make other restaurants look closed', async () => {
    const city = restaurants.find(({ id }) => id === 'R007')?.city ?? CITY;
    const mcp = await connect({ city });
    const found = await mcp.ok('search_restaurants', { limit: 20 });
    const open = found.restaurants.filter((r: { can_order: boolean }) => r.can_order);
    expect(open.length).toBeGreaterThan(5);
  });
});
