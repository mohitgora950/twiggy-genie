import { ALLERGENS } from '../dataset/schema.js';

export type Allergen = (typeof ALLERGENS)[number];

const OTHER_NAMES = new Map<string, Allergen[]>([
  ['peanuts', ['peanut']],
  ['groundnut', ['peanut']],
  ['groundnuts', ['peanut']],
  ['tree_nuts', ['tree_nut']],
  ['nut', ['peanut', 'tree_nut']],
  ['nuts', ['peanut', 'tree_nut']],
  ['cashew', ['tree_nut']],
  ['cashews', ['tree_nut']],
  ['almond', ['tree_nut']],
  ['almonds', ['tree_nut']],
  ['milk', ['dairy']],
  ['lactose', ['dairy']],
  ['wheat', ['gluten']],
  ['soya', ['soy']],
  ['eggs', ['egg']],
  ['prawn', ['shellfish']],
  ['prawns', ['shellfish']],
  ['shrimp', ['shellfish']],
  ['crab', ['shellfish']],
]);

/** Returns the tracked allergens a word refers to, or undefined if we do not track it. */
export function parseAllergen(input: string): Allergen[] | undefined {
  const name = input
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  const exact = ALLERGENS.find((allergen) => allergen === name);
  return exact ? [exact] : OTHER_NAMES.get(name);
}
