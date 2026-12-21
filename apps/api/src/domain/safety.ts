import type { Dish } from '../repositories/catalog.js';
import type { Allergen } from './allergens.js';
import type { DIETS } from './profile.js';
import { words } from './text.js';

export type Diet = (typeof DIETS)[number];

/** What a dish is checked against: the profile plus anything mentioned in chat. */
export interface Guard {
  diet: Diet;
  allergens: Allergen[];
  untracked: string[];
}

export interface Block {
  code: 'ALLERGEN_BLOCKED' | 'DIET_BLOCKED';
  reason: string;
}

type CheckedDish = Pick<Dish, 'name' | 'vegType' | 'jainFriendly' | 'allergens'>;

const DIET_REASON: Record<Diet, string> = {
  veg: 'not vegetarian',
  eggetarian: 'contains meat or fish',
  jain: 'not Jain-friendly',
  nonveg: '',
};

export function dietAllows(diet: Diet, dish: CheckedDish): boolean {
  switch (diet) {
    case 'veg':
      return dish.vegType === 'veg';
    case 'eggetarian':
      return dish.vegType !== 'nonveg';
    case 'jain':
      return dish.vegType === 'veg' && dish.jainFriendly;
    case 'nonveg':
      return true;
  }
}

function singular(word: string): string {
  return word.replace(/s$/, '');
}

/** The data has no "fish" allergen, but the name "Fish Fry" still tells us enough to block it. */
function untrackedInName(untracked: string[], dishName: string): string[] {
  const inName = new Set(words(dishName).map(singular));
  return untracked.filter((name) =>
    words(name).some((word) => word.length >= 4 && inName.has(singular(word))),
  );
}

/** Every reason this dish must not be ordered. An empty list means it is safe. */
export function blocksFor(guard: Guard, dish: CheckedDish): Block[] {
  const allergens = [
    ...dish.allergens
      .filter((allergen) => guard.allergens.includes(allergen))
      .map((allergen) => `contains ${allergen}`),
    ...untrackedInName(guard.untracked, dish.name).map((name) => `the name mentions "${name}"`),
  ];
  return [
    ...allergens.map((reason): Block => ({ code: 'ALLERGEN_BLOCKED', reason })),
    ...(dietAllows(guard.diet, dish)
      ? []
      : [{ code: 'DIET_BLOCKED', reason: DIET_REASON[guard.diet] } satisfies Block]),
  ];
}
