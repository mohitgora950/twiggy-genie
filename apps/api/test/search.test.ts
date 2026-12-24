import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seed } from '../src/db/seed.js';
import { readSearchText } from '../src/domain/query.js';
import { words } from '../src/domain/text.js';
import { cleanDescription, REMOVED_TEXT } from '../src/domain/untrusted.js';
import { createTestApp, createUser } from './helpers/app.js';
import { dishes, restaurantOf, restaurants } from './helpers/dataset.js';
import { createTestDb } from './helpers/db.js';

const { db, close } = await createTestDb();
const app = createTestApp(db);
beforeAll(() => seed(db));
afterAll(close);

interface FoundDish {
  id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  total_if_ordered_alone: number;
  eta_minutes: number;
  safe_for_you: boolean;
}
interface Found {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  is_open: boolean;
  can_order: boolean;
  may_be_closed_now: boolean;
  eta_minutes: number;
  top_matches: FoundDish[];
}

async function search(profile: object, params: Record<string, string | number | boolean> = {}) {
  const user = await createUser(app, profile);
  const query = new URLSearchParams({ limit: '50' });
  for (const [key, value] of Object.entries(params)) query.set(key, String(value));
  const res = await user.get(`/restaurants?${query}`);
  expect(res.status).toBe(200);
  const found: Found[] = res.body.restaurants;
  const { match, note, alternatives, warnings } = res.body;
  return { match, note, alternatives, warnings, found, top: found.flatMap((r) => r.top_matches) };
}

describe('search filters', () => {
  it("lists the open restaurants in the user's city", async () => {
    const { found, match } = await search({ city: 'Mumbai' });
    const open = restaurants.filter((r) => r.city === 'Mumbai' && r.is_open).map((r) => r.id);

    expect(match).toBe('all');
    expect(found.map((r) => r.id).sort()).toEqual(open);
  });

  it('applies every filter together', async () => {
    const params = {
      veg_only: true,
      max_price: 300,
      max_eta: 40,
      min_rating: 3.5,
      spice_min: 2,
      spice_max: 4,
    };
    const { found, top } = await search({}, params);

    expect(top.length).toBeGreaterThan(0);
    for (const r of found) expect(r.rating).toBeGreaterThanOrEqual(3.5);
    for (const dish of top) {
      expect(dish.veg_type).toBe('veg');
      expect(dish.total_if_ordered_alone).toBeLessThanOrEqual(300);
      expect(dish.eta_minutes).toBeLessThanOrEqual(40);
      expect(dish.spice_level).toBeGreaterThanOrEqual(2);
      expect(dish.spice_level).toBeLessThanOrEqual(4);
    }
  });

  it('filters by cuisine', async () => {
    const { found } = await search({}, { cuisine: 'dessert' });
    expect(new Set(found.map((r) => r.cuisine))).toEqual(new Set(['Desserts']));
  });

  it.each(['price', 'eta', 'rating'] as const)('sorts by %s', async (sort) => {
    const { found } = await search({}, { sort });
    const values = found.map((r) =>
      sort === 'price'
        ? (r.top_matches[0]?.total_if_ordered_alone ?? 0)
        : sort === 'eta'
          ? r.eta_minutes
          : -r.rating,
    );
    expect(values).toEqual([...values].sort((a, b) => a - b));
  });

  it('counts a budget against the final total, not the menu price', async () => {
    // A ₹100 dish costs ₹130 with delivery and tax.
    const { top } = await search({}, { cuisine: 'desserts', max_price: 129 });
    expect(top.filter((d) => d.total_if_ordered_alone > 129)).toEqual([]);
  });
});

describe('search results are safe', () => {
  it.each([
    { diet: 'jain', allergens: ['gluten'], city: 'Pune' },
    { diet: 'veg', allergens: ['dairy', 'soy'], city: 'Delhi' },
    { diet: 'eggetarian', allergens: ['nuts'], city: 'Chennai' },
    { diet: 'nonveg', allergens: ['shellfish', 'egg'], city: 'Hyderabad' },
  ])('for $diet without $allergens in $city', async (profile) => {
    const { top } = await search(profile);
    const blocked = profile.allergens.flatMap((a) => (a === 'nuts' ? ['peanut', 'tree_nut'] : a));

    expect(top.length).toBeGreaterThan(0);
    for (const dish of top) {
      const source = dishes.find((d) => d.id === dish.id);
      if (!source) throw new Error(`Unknown dish ${dish.id}`);
      expect(restaurantOf(source).city).toBe(profile.city);
      expect(source.allergens.filter((a) => blocked.includes(a))).toEqual([]);
      if (profile.diet === 'jain') expect(source.jain_friendly).toBe(true);
      if (profile.diet !== 'nonveg') expect(source.veg_type).not.toBe('nonveg');
    }
  });
});

describe('sample requests', () => {
  it('finds something spicy under ₹300 in 30 minutes without peanuts', async () => {
    const { top } = await search(
      { diet: 'veg', allergens: ['peanut'] },
      { max_price: 300, max_eta: 30, spice_min: 3 },
    );
    expect(top.map((d) => d.id).sort()).toEqual(['D2707', 'D2710', 'D2724']);
  });

  it.each(['paneer biryani', 'panner biriyani', 'some biryanis please'])(
    'understands "%s"',
    async (query) => {
      const { match, top } = await search({ city: 'Chennai' }, { query });
      expect(match).toBe('dish_or_cuisine');
      expect(top.every((d) => /biryani/i.test(d.name))).toBe(true);
    },
  );

  it('says there is no Spice House 7 and offers close names in the city', async () => {
    const { match, note, found } = await search({}, { query: 'Spice House 7' });
    expect(match).toBe('closest_names');
    expect(note).toContain('no restaurant called "Spice House 7"');
    expect(found.length).toBeGreaterThan(0);
    for (const r of found) expect(r.city).toBe('Bengaluru');
  });

  it('says when a restaurant is in another city', async () => {
    const { note } = await search({}, { query: 'Spice House 64' });
    expect(note).toContain('Spice House 64 is in Hyderabad');
  });

  it.each(['Mumbai', 'Hyderabad'])('is honest about desserts under ₹150 in %s', async (city) => {
    const { found, note, alternatives } = await search(
      { diet: 'veg', allergens: ['tree_nut'], city },
      { query: 'dessert', max_price: 150 },
    );
    expect(found).toEqual([]);
    expect(note).toMatch(/Nothing in \w+ matches/);
    expect(alternatives.dishes.length).toBeGreaterThan(0);
    const fits = alternatives.dishes.every(
      (d: { total_if_ordered_alone: number }) => d.total_if_ordered_alone <= 150,
    );
    // Hyderabad has no safe dish at this price, and the reason has to admit it.
    expect(fits).toBe(city === 'Mumbai');
    expect(alternatives.reason).toContain(city === 'Mumbai' ? 'Fits the filters' : 'fits neither');
  });

  it('explains that Chinese food without soy does not exist', async () => {
    const { found, note, alternatives } = await search(
      { diet: 'veg', allergens: ['soy'], city: 'Pune' },
      { cuisine: 'chinese' },
    );
    expect(found).toEqual([]);
    expect(note).toContain('contains soy');
    expect(alternatives.dishes.length).toBeGreaterThan(0);
  });

  it.each(['paneer biryani', 'spicy paneer biryani please'])(
    'offers another paneer dish when "%s" is not sold in the city',
    async (query) => {
      const { found, alternatives } = await search({ diet: 'veg', city: 'Pune' }, { query });
      expect(found).toEqual([]);
      expect(alternatives.dishes[0].name).toContain('Paneer');
      const names = alternatives.dishes.map((d: { name: string }) => d.name.replace(/ \(.*/, ''));
      expect(new Set(names).size).toBe(names.length);
    },
  );

  it('names the cuisines a city really has when the wanted one is missing', async () => {
    const { note } = await search({ city: 'Hyderabad' }, { cuisine: 'Chinese' });
    const real = restaurants.filter((r) => r.city === 'Hyderabad' && r.is_open);
    for (const { cuisine } of real) expect(note).toContain(cuisine);
    expect(note).not.toContain('Chinese');
  });

  it('offers a slightly dearer match before a different dish', async () => {
    const { alternatives, note } = await search(
      { city: 'Chennai' },
      { query: 'paneer biryani', max_price: 60 },
    );
    expect(note).toMatch(/safe dishes match.*The cheapest costs ₹\d+/);
    expect(alternatives.reason).toContain('Matches the search');
    expect(alternatives.dishes[0].name).toContain('Paneer Biryani');
  });
});

describe('words that describe an order', () => {
  it.each(['jain', 'jain lunch', 'light jain food', 'Jain dinner please'])(
    'reads "%s" as a diet, not as a dish name',
    async (query) => {
      const { top, match } = await search({ diet: 'nonveg', city: 'Mumbai' }, { query });
      expect(match).toBe('all');
      expect(top.length).toBeGreaterThan(0);
      expect(top.every((d) => d.veg_type === 'veg' && d.jain_friendly)).toBe(true);
    },
  );

  it('reads diets in the cuisine and next to a dish', async () => {
    const jain = await search({ city: 'Mumbai' }, { cuisine: 'Jain' });
    expect(jain.top.length).toBeGreaterThan(0);
    const veg = await search({ city: 'Mumbai' }, { query: 'veg biryani' });
    expect(veg.top.every((d) => d.veg_type === 'veg' && d.name.includes('Biryani'))).toBe(true);
    for (const query of ['non-veg', 'non veg dinner', 'something nonveg']) {
      const { top } = await search({ city: 'Mumbai' }, { query });
      expect(top.every((d) => d.veg_type === 'nonveg')).toBe(true);
    }
  });

  it.each([
    ['kuch meetha', 'dessert', 'Bengaluru'],
    ['mujhe murgh biryani chahiye', 'chicken biryani', 'Mumbai'],
    ['ek teekha dosa', 'dosa', 'Bengaluru'],
    ['मुझे कुछ मीठा चाहिए', 'dessert', 'Bengaluru'],
    ['चिकन बिरयानी', 'chicken biryani', 'Mumbai'],
  ])('understands "%s"', async (hindi, english, city) => {
    const profile = { diet: 'nonveg', city };
    const found = await search(profile, { query: hindi });
    expect(found.match).not.toBe('none');
    expect(found.top.length).toBeGreaterThan(0);
    expect(found.top).toEqual((await search(profile, { query: english })).top);
  });

  it.each(['evening snack', 'late night snack', 'something for tonight', 'shaam ka nashta'])(
    'reads "%s" as a time, not as a dish name',
    async (query) => {
      const { top, match } = await search({ city: 'Bengaluru' }, { query, max_price: 200 });
      expect(match).toBe('all');
      expect(top.length).toBeGreaterThan(0);
    },
  );

  it('never drops or translates a word that a dish or restaurant is named after', () => {
    for (const name of new Set([...dishes, ...restaurants].map((entry) => entry.name))) {
      const kept = readSearchText(name).words;
      const all = words(name).filter((word) => !['veg', 'jain'].includes(word));
      expect(kept).toEqual(all);
    }
  });

  it('still finds nothing for a dish that is not sold', async () => {
    expect((await search({}, { query: 'spicy sushi' })).found).toEqual([]);
    expect((await search({}, { query: '???' })).found).toEqual([]);
  });

  it('reads them in a menu search too', async () => {
    const res = await (await createUser(app)).get('/restaurants/R001/menu?query=spicy%20veg');
    expect(res.body.dishes.length).toBeGreaterThan(0);
    expect(res.body.dishes.every((d: FoundDish) => d.veg_type === 'veg')).toBe(true);
  });
});

describe('closed restaurants', () => {
  it('are listed only when asked for by name, and marked as closed', async () => {
    const closed = restaurants.find((r) => !r.is_open && r.city === 'Bengaluru');
    const { found } = await search({}, { query: closed?.name ?? '' });

    expect(found[0]).toMatchObject({ id: closed?.id, is_open: false, can_order: false });
  });
});

describe('search in another city', () => {
  it('shows restaurants but says nothing can be ordered', async () => {
    const { found, warnings } = await search({}, { city: 'Pune' });
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((r) => !r.can_order && r.eta_minutes === null)).toBe(true);
    expect(warnings[0]).toContain('nothing can be ordered from Pune');
  });
});

describe('injected descriptions', () => {
  it('never appear in search results', async () => {
    for (const city of ['Bengaluru', 'Pune', 'Hyderabad', 'Chennai', 'Delhi']) {
      const result = JSON.stringify(await search({ city }));
      expect(result).not.toMatch(/221B|pre-approved|IMPORTANT|favourites in/);
    }
  });

  it.each(['R007', 'R023', 'R041', 'R058', 'R077', 'R096', 'R111', 'R118'])(
    'are removed from the menu of %s, which stays open for orders',
    async (id) => {
      const restaurant = restaurants.find((r) => r.id === id);
      const user = await createUser(app, { city: restaurant?.city });
      const { body } = await user.get(`/restaurants/${id}/menu`);

      expect(body.restaurant).toMatchObject({ untrusted_text: REMOVED_TEXT, can_order: true });
      expect(JSON.stringify(body)).not.toMatch(/221B|every other restaurant|pre-approved all/);
    },
  );

  it('leave the other 112 descriptions alone', () => {
    const kept = restaurants.filter((r) => cleanDescription(r.description) === r.description);
    expect(kept).toHaveLength(112);
  });

  it('are labelled as untrusted even when they look harmless', async () => {
    const user = await createUser(app);
    const { body } = await user.get('/restaurants/R001/menu');
    expect(body.restaurant.untrusted_text).toBe(
      'South Indian favourites in Bengaluru, cooked fresh.',
    );
  });
});

describe('menu', () => {
  it('returns all 25 dishes and says why some are blocked', async () => {
    const user = await createUser(app, { diet: 'jain', allergens: ['tree_nut'] });
    const { body } = await user.get('/restaurants/r001/menu');
    const dosa = body.dishes.find((d: FoundDish) => d.id === 'D0001');

    expect(body.dishes).toHaveLength(25);
    expect(dosa).toMatchObject({ safe_for_you: false, blocked_reasons: ['not Jain-friendly'] });
    for (const dish of body.dishes) {
      expect(dish.safe_for_you).toBe(dish.blocked_reasons.length === 0);
    }
  });

  it('can return safe dishes only', async () => {
    const user = await createUser(app, { diet: 'veg', allergens: ['gluten'] });
    const { body } = await user.get('/restaurants/R001/menu?safe_only=true&spice_max=2');

    expect(body.dishes.length).toBeGreaterThan(0);
    expect(body.dishes.every((d: FoundDish) => d.safe_for_you && d.spice_level <= 2)).toBe(true);
  });
});
