import { words } from './text.js';

export type Kind = 'veg' | 'jain' | 'nonveg';

interface SearchText {
  /** What to look for in dish names, cuisines and restaurant names. */
  words: string[];
  /** Set if the text names a diet, such as "jain lunch". */
  kind: Kind | null;
}

/** Words that describe an order, not a dish. No dish or cuisine in the data uses them. */
const FILLER = new Set(
  `a an the some any something food foods dish dishes please order want for and
  breakfast lunch dinner snack snacks meal meals supper
  morning afternoon evening night midnight late today tonight subah shaam raat
  spicy hot mild light quick tasty nice good best fresh cheap
  kuch kuchh khana khane khaana mujhe mujhko ek aur ka ke ki ko se wala wali wale chahiye liye
  teekha tikha teekhi tikhi halka sasta sasti garam accha acha achha nashta naashta
  कुछ खाना मुझे एक और का के की को से वाला वाली चाहिए तीखा हल्का सस्ता गरम अच्छा नाश्ता`.split(/\s+/),
);

/** Hindi words for foods, and the English word that our data uses. */
const TRANSLATIONS = new Map(
  Object.entries({
    dessert: 'meetha meethi mitha mithai मीठा मीठी मिठाई',
    chicken: 'murgh murg murga मुर्गा चिकन',
    fish: 'machli machhli machhi मछली',
    prawn: 'jhinga jheenga झींगा',
    egg: 'anda ande अंडा अंडे',
    rice: 'chawal चावल',
    biryani: 'बिरयानी',
    paneer: 'पनीर',
    dosa: 'डोसा',
    idli: 'इडली',
    paratha: 'पराठा परांठा',
    thali: 'थाली',
  }).flatMap(([english, hindi]) => hindi.split(' ').map((word) => [word, english] as const)),
);

const KINDS = new Map<string, Kind>([
  ['jain', 'jain'],
  ['veg', 'veg'],
  ['vegetarian', 'veg'],
  ['vegan', 'veg'],
  ['nonveg', 'nonveg'],
  ['shakahari', 'veg'],
  ['शाकाहारी', 'veg'],
]);

/**
 * Assistants often write "jain lunch" or "spicy veg biryani" into a search. Only "biryani"
 * is part of a dish name, so the rest must not make the search fail.
 */
export function readSearchText(text: string): SearchText {
  const all = words(text.replace(/\bnon[\s-]*veg(?:etarian)?\b/gi, 'nonveg'));
  const kinds = all.flatMap((word) => KINDS.get(word) ?? []);
  return {
    words: all
      .filter((word) => !FILLER.has(word) && !KINDS.has(word))
      .map((word) => TRANSLATIONS.get(word) ?? word),
    kind: kinds.find((kind) => kind === 'jain') ?? kinds[0] ?? null,
  };
}

export function isKind(dish: { veg_type: string; jain_friendly: boolean }, kind: Kind | null) {
  if (kind === null) return true;
  if (kind === 'nonveg') return dish.veg_type === 'nonveg';
  return dish.veg_type === 'veg' && (kind === 'veg' || dish.jain_friendly);
}
