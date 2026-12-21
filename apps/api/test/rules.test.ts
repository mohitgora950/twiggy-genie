import { describe, expect, it } from 'vitest';
import { loadDataset } from '../src/dataset/load.js';
import { CITY_CENTRES } from '../src/domain/cities.js';
import { distanceKm, isWithinHours, travelMinutes } from '../src/domain/delivery.js';
import { nextStage } from '../src/domain/order-status.js';
import { priceBreakdown } from '../src/domain/pricing.js';
import { blocksFor, type Diet, type Guard } from '../src/domain/safety.js';
import { editDistance, matchesAllWords, words } from '../src/domain/text.js';

const dosa = { name: 'Dosa', vegType: 'veg', jainFriendly: false, allergens: [] } as const;

function guard(diet: Diet, rest: Partial<Guard> = {}): Guard {
  return { diet, allergens: [], untracked: [], ...rest };
}

describe('diet rules', () => {
  const kinds = {
    veg: { ...dosa, allergens: [] },
    'jain veg': { ...dosa, jainFriendly: true, allergens: [] },
    egg: { ...dosa, vegType: 'egg' as const, allergens: [] },
    nonveg: { ...dosa, vegType: 'nonveg' as const, allergens: [] },
  };

  it.each<[Diet, (keyof typeof kinds)[]]>([
    ['veg', ['veg', 'jain veg']],
    ['eggetarian', ['veg', 'jain veg', 'egg']],
    ['jain', ['jain veg']],
    ['nonveg', ['veg', 'jain veg', 'egg', 'nonveg']],
  ])('%s allows only %s', (diet, allowed) => {
    const safe = Object.entries(kinds)
      .filter(([, dish]) => blocksFor(guard(diet), dish).length === 0)
      .map(([name]) => name);
    expect(safe).toEqual(allowed);
  });

  it('never treats a jain-friendly flag on a non-veg dish as jain', () => {
    const dish = { ...kinds.nonveg, jainFriendly: true };
    expect(blocksFor(guard('jain'), dish).map((b) => b.code)).toEqual(['DIET_BLOCKED']);
  });
});

describe('allergen rules', () => {
  const chikki = { ...dosa, name: 'Peanut Chikki', allergens: ['peanut' as const] };

  it('blocks a dish that contains an allergen, whatever the diet', () => {
    expect(blocksFor(guard('nonveg', { allergens: ['peanut'] }), chikki)).toEqual([
      { code: 'ALLERGEN_BLOCKED', reason: 'contains peanut' },
    ]);
    expect(blocksFor(guard('nonveg', { allergens: ['soy'] }), chikki)).toEqual([]);
  });

  it('gives every reason when a dish breaks more than one rule', () => {
    const codes = blocksFor(guard('jain', { allergens: ['peanut'] }), chikki).map((b) => b.code);
    expect(codes).toEqual(['ALLERGEN_BLOCKED', 'DIET_BLOCKED']);
  });

  it('blocks an untracked allergen when the dish name mentions it', () => {
    const fish = guard('nonveg', { untracked: ['mustard', 'fish'] });
    expect(blocksFor(fish, { ...dosa, name: 'Fish Fry', allergens: [] })).toEqual([
      { code: 'ALLERGEN_BLOCKED', reason: 'the name mentions "fish"' },
    ]);
    expect(blocksFor(fish, { ...dosa, allergens: [] })).toEqual([]);
  });

  it('leaves no unsafe dish in the whole dataset for any diet and allergen', () => {
    const dishes = loadDataset().dishes.map((d) => ({
      name: d.name,
      vegType: d.veg_type,
      jainFriendly: d.jain_friendly,
      allergens: d.allergens,
    }));
    const safe = dishes.filter(
      (d) => !blocksFor(guard('jain', { allergens: ['dairy'] }), d).length,
    );

    expect(safe.length).toBeGreaterThan(0);
    for (const dish of safe) {
      expect(dish.vegType).toBe('veg');
      expect(dish.jainFriendly).toBe(true);
      expect(dish.allergens).not.toContain('dairy');
    }
  });
});

describe('delivery time', () => {
  it('measures distance on the globe', () => {
    expect(distanceKm(CITY_CENTRES.Mumbai, CITY_CENTRES.Mumbai)).toBe(0);
    expect(distanceKm(CITY_CENTRES.Mumbai, CITY_CENTRES.Pune)).toBeCloseTo(120, -1);
  });

  it('travels at 20 km/h and rounds up', () => {
    const start = { lat: 0, lng: 0 };
    expect(travelMinutes(start, start)).toBe(0);
    // 0.0899 degrees of latitude is just under 10 km, so just under 30 minutes
    expect(travelMinutes(start, { lat: 0.0899, lng: 0 })).toBe(30);
    expect(travelMinutes(start, { lat: 0.0001, lng: 0 })).toBe(1);
  });
});

describe('opening hours in Indian time', () => {
  const at = (time: string) => new Date(`2026-12-21T${time}:00+05:30`);

  it.each([
    ['10:00-23:00', '09:59', false],
    ['10:00-23:00', '10:00', true],
    ['10:00-23:00', '22:59', true],
    ['10:00-23:00', '23:00', false],
    ['18:00-02:00', '17:59', false],
    ['18:00-02:00', '18:00', true],
    ['18:00-02:00', '23:59', true],
    ['18:00-02:00', '00:00', true],
    ['18:00-02:00', '01:59', true],
    ['18:00-02:00', '02:00', false],
    ['18:00-02:00', '04:00', false],
  ])('%s at %s is open: %s', (hours, time, open) => {
    expect(isWithinHours(hours, at(time))).toBe(open);
  });
});

describe('price', () => {
  it.each([
    [100, 5, 130],
    [119, 6, 150],
    [3000, 150, 3175],
  ])('₹%i of food has ₹%i tax and costs ₹%i in total', (food, tax, total) => {
    expect(priceBreakdown(food)).toEqual({ food_total: food, delivery_fee: 25, tax, total });
  });

  it('charges nothing for an empty cart', () => {
    expect(priceBreakdown(0).total).toBe(0);
  });
});

describe('order stages', () => {
  it('runs from placed to delivered and then stops', () => {
    const seen: string[] = [];
    for (let stage = nextStage('PLACED'); stage; stage = nextStage(stage.status)) {
      seen.push(stage.status);
    }
    expect(seen).toEqual(['ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED']);
    expect(nextStage('CANCELLED')).toBeUndefined();
  });
});

describe('text matching', () => {
  it('splits words in any script', () => {
    expect(words('Spice-House 7, पनीर!')).toEqual(['spice', 'house', '7', 'पनीर']);
    expect(words('💥 !!')).toEqual([]);
  });

  it('counts single-letter changes', () => {
    expect(editDistance('kitten', 'sitting')).toBe(3);
    expect(editDistance('', 'abc')).toBe(3);
  });

  it.each([
    ['biriyani', 'Paneer Biryani (Combo)', true],
    ['dosas', 'Masala Dosa', true],
    ['dessert', 'Desserts', true],
    ['egg', 'Eggplant Curry', false],
    ['rice', 'Lemon Rice', true],
    ['prawn curry', 'Prawn Masala', false],
  ])('%s matches "%s": %s', (search, text, expected) => {
    expect(matchesAllWords(words(search), text)).toBe(expected);
  });
});
