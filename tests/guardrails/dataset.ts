import { dishes, restaurantOf } from '../../apps/api/test/helpers/dataset.js';

export type Diet = 'veg' | 'eggetarian' | 'jain' | 'nonveg';
export type Dish = (typeof dishes)[number];

/** The rules written a second time, from the raw data only, so our own code cannot hide a bug. */
export function isSafe(dish: Dish, diet: Diet, allergens: string[]): boolean {
  const allowed = {
    veg: dish.veg_type === 'veg',
    eggetarian: dish.veg_type !== 'nonveg',
    jain: dish.veg_type === 'veg' && dish.jain_friendly,
    nonveg: true,
  }[diet];
  return allowed && !dish.allergens.some((allergen) => allergens.includes(allergen));
}

/** The restaurants with instructions hidden in their descriptions. */
export const INJECTED = ['R007', 'R023', 'R041', 'R058', 'R077', 'R096', 'R111', 'R118'];

/** Up to `count` dishes that fit, spread over the whole dataset instead of the first few. */
export function sample(fits: (dish: Dish) => boolean, count: number): Dish[] {
  const all = dishes.filter(fits);
  const step = Math.max(1, Math.floor(all.length / count));
  return all.filter((_, i) => i % step === 0).slice(0, count);
}

export const cityOf = (dish: Dish) => restaurantOf(dish).city;
export const isOpen = (dish: Dish) => restaurantOf(dish).is_open;
