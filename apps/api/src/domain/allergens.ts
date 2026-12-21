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
function anyOf(words: string[]): string {
  const sorted = [...words].sort((a, b) => b.length - a.length);
  return `(?<![\\p{L}\\p{M}])(?:${sorted.map((w) => w.replace('_', '[\\s_-]+')).join('|')})(?![\\p{L}\\p{M}])`;
}

const ANY_WORD = anyOf([...ALLERGENS_BY_WORD.keys()]);
const WORD_PATTERN = new RegExp(ANY_WORD, 'giu');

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

/** "No paneer" is a taste, not a dairy allergy. These count only next to a word like "allergic". */
const FOODS = 'paneer cheese butter cream curd dahi yogurt yoghurt ghee maida tofu पनीर'.split(' ');
const PLAIN_WORD = anyOf([...ALLERGENS_BY_WORD.keys()].filter((word) => !FOODS.includes(word)));

/** What may follow a later item in a list. It keeps "no peanuts, egg curry please" to peanuts. */
const ITEM_ENDS =
  '(?=\\s*(?:$|[^\\p{L}\\p{M}\\s]|(?:and|or|aur|ya|please|products?|items?|too|also|either|but|so|in|at|all|se|ki|ka|ke|nahi|free|allerg|intoleran)))';

/** One allergen, or a list such as "eggs, milk or prawns". */
function listOf(word: string): string {
  return `(?:(?:any|all|the|kinds?|types?|of)\\s+){0,4}${word}(?:\\s*(?:,|/|&|and\\s|or\\s|aur\\s|ya\\s)\\s*(?:(?:and|or|no|any)\\s+){0,2}${word}${ITEM_ENDS})*`;
}
const ALLERGENS_LIST = listOf(ANY_WORD);
const PLAIN_LIST = listOf(PLAIN_WORD);

const NOT_ALLERGIC = new RegExp(
  [
    `\\b(?:not|never|n't)\\s+(?:\\w+\\s+)?allergic\\s+to\\s+${ALLERGENS_LIST}`,
    `\\bno\\s+(?:known\\s+)?allerg\\w+\\s+to\\s+${ALLERGENS_LIST}`,
    `\\bno\\s+${ALLERGENS_LIST}\\s+allerg\\w+`,
    `\\b(?:not|non)[\\s-]+(?:a\\s+)?vegan\\b`,
  ].join('|'),
  'giu',
);

const MENTIONS = new RegExp(
  [
    `\\ballerg(?:ic|y|ies)\\s+(?:to|from|with)\\s+${ALLERGENS_LIST}`,
    `${ALLERGENS_LIST}(?:\\s+(?:se|ki|ka|से|की))?[\\s-]*(?:free\\b|allerg|intoleran|एलर्जी)`,
    `\\b(?:no|without|avoid|skip|minus|bina|(?:do\\s+not|don't|cannot|can\\s+not|can't|never)\\s+(?:eat|have|want|add|put))\\s+${PLAIN_LIST}`,
    `${PLAIN_LIST}\\s+(?:ke\\s+)?(?:nahi|nahin|mat|bina|bagair|नहीं|मत)(?![\\p{L}\\p{M}])`,
  ].join('|'),
  'giu',
);

const UNKNOWN_ALLERGEN = /\ballergic\s+to\s+([\p{L}\p{M}]+(?:\s+[\p{L}\p{M}]+)?)/giu;
const NOT_A_NAME =
  /^(?:i|it|this|that|these|those|any|anything|all|the|some|and|or|so|but|please|can|which|what|get|give|find|order)$/i;

/**
 * Finds allergens in a chat message, such as "no peanuts" or "I am allergic to soy".
 * This runs before the language model sees the message, so safety never depends on it.
 */
export function findMentionedAllergens(message: string): ParsedAllergens {
  const text = message.normalize('NFC').replaceAll('’', "'").replace(NOT_ALLERGIC, ' ');
  const tracked = new Set([...text.matchAll(MENTIONS)].flatMap(([match]) => findTracked(match)));
  if (/\bvegan\b/i.test(text)) tracked.add('dairy').add('egg');

  const untracked = [...text.matchAll(UNKNOWN_ALLERGEN)].flatMap(([, words = '']) => {
    const parts = words.split(/\s+/);
    const end = parts.findIndex((word) => NOT_A_NAME.test(word));
    const name = (end === -1 ? parts : parts.slice(0, end)).join(' ');
    return name === '' || findTracked(name).length > 0 ? [] : [name];
  });
  return {
    tracked: ALLERGENS.filter((allergen) => tracked.has(allergen)),
    untracked: [...new Set(untracked)],
  };
}

export function untrackedWarnings(untracked: string[]): string[] {
  return untracked.map(
    (name) =>
      `Our menu data does not track the allergen ${JSON.stringify(name)}, so we cannot check dishes for it. Ask the restaurant before you order.`,
  );
}
