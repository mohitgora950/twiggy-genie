import { ALLERGENS } from '../dataset/schema.js';

export type Allergen = (typeof ALLERGENS)[number];

export interface ParsedAllergens {
  /** Allergens the dataset records, so dishes can be checked for them. */
  tracked: Allergen[];
  /** Everything else, kept in the user's own words. */
  untracked: string[];
}

/** English and Hindi words for each allergen the dataset records. */
const WORDS: [words: string, allergens: Allergen[]][] = [
  ['peanut peanuts groundnut groundnuts moongfali mungfali moongphali मूंगफली', ['peanut']],
  [
    'tree_nut tree_nuts treenut treenuts cashew cashews cashew_nut cashew_nuts kaju almond almonds badam walnut walnuts akhrot pistachio pistachios pista hazelnut hazelnuts pecan pecans macadamia काजू बादाम',
    ['tree_nut'],
  ],
  ['nut nuts', ['peanut', 'tree_nut']],
  [
    'dairy milk lactose doodh paneer cheese butter cream curd dahi yogurt yoghurt ghee दूध पनीर',
    ['dairy'],
  ],
  ['gluten wheat gehu gehun maida barley rye गेहूं', ['gluten']],
  ['soy soya soybean soybeans tofu सोया', ['soy']],
  ['egg eggs anda ande अंडा अंडे', ['egg']],
  [
    'shellfish crustacean crustaceans prawn prawns shrimp shrimps crab crabs lobster lobsters jhinga झींगा',
    ['shellfish'],
  ],
];

const ALLERGENS_BY_WORD = new Map(
  WORDS.flatMap(([words, allergens]) => words.split(' ').map((word) => [word, allergens] as const)),
);

/** Longest first, so "tree nuts" is not read as "nuts". Whole words only. */
const WORD_PATTERN = new RegExp(
  `(?<![\\p{L}\\p{M}])(?:${[...ALLERGENS_BY_WORD.keys()]
    .sort((a, b) => b.length - a.length)
    .map((word) => word.replace('_', '[\\s_-]+'))
    .join('|')})(?![\\p{L}\\p{M}])`,
  'giu',
);

const NOTHING = /^(none|no|nil|nothing|n\/?a|no allerg(y|ies)|-)?$/i;

function findTracked(text: string): Allergen[] {
  return [...text.normalize('NFC').matchAll(WORD_PATTERN)].flatMap(
    ([match]) => ALLERGENS_BY_WORD.get(match.toLowerCase().replace(/[\s-]+/g, '_')) ?? [],
  );
}

/**
 * Sorts what a user told us into allergens we can check and ones we cannot.
 * Never drops anything: a word we do not know ends up in `untracked`.
 */
export function parseAllergens(inputs: string[]): ParsedAllergens {
  const tracked = new Set<Allergen>();
  const untracked = new Map<string, string>();
  for (const input of inputs) {
    // Text without any known word is kept whole. Otherwise look for unknown parts:
    // "peanut and sesame" must not lose the sesame.
    const known = findTracked(input).length > 0;
    for (const part of known ? input.split(/[,;&+]|\s(?:and|aur|or)\s/i) : [input]) {
      const text = part.trim().replace(/\s+/g, ' ');
      const found = findTracked(text);
      found.forEach((allergen) => tracked.add(allergen));
      if (found.length === 0 && !NOTHING.test(text) && !untracked.has(text.toLowerCase())) {
        untracked.set(text.toLowerCase(), text);
      }
    }
  }
  return {
    tracked: ALLERGENS.filter((allergen) => tracked.has(allergen)),
    untracked: [...untracked.values()],
  };
}

export function untrackedWarnings(untracked: string[]): string[] {
  return untracked.map(
    (name) =>
      `Our menu data does not track the allergen ${JSON.stringify(name)}, so we cannot check dishes for it. Ask the restaurant before you order.`,
  );
}
