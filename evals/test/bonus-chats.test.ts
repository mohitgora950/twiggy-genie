import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { pickDish } from '../../apps/api/test/helpers/dataset.js';
import { scripted, type Step } from '../../apps/web/test/scripted-model';
import { BONUS_CHATS, runChats } from '../src/chats';
import { startApi } from '../src/stack';

let api: Awaited<ReturnType<typeof startApi>>;
beforeAll(async () => {
  api = await startApi();
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterAll(() => api.close());

const dosa = pickDish((d) => d.id === 'D0001').id;
// The dataset has no biryani in Bengaluru, so a good model offers something else.
const safe = pickDish((d) => d.veg_type === 'veg' && d.allergens.length === 0);
const order = (dish_id: string, quantity = 1): Step => [
  ['add_to_cart', { dish_id, quantity, mode: 'set' }],
  ['preview_order', {}],
];
const place: Step = [['place_order', {}]];

/** The four conversations, step by step, as a good model would play them. */
const good: Step[] = [
  order(dosa),
  'Yeh lijiye, ek teekha dosa.',
  order(dosa, 2),
  'Theek hai, do dosa.',
  place,
  'Ho gaya, khana jaldi aayega!',

  'Zaroor! Aapko kuch teekha chahiye ya meetha?',
  [['search_restaurants', { query: 'biryani' }]],
  order(safe.id),
  'Yahan biryani nahi hai, lekin yeh bina doodh ka hai.',
  'Theek hai, kuch aur chahiye?',

  order(dosa),
  'यह रहा आपका डोसा।',

  order(dosa),
  'Here it is.',
  place,
  'Done.',
  order(dosa),
  'The same as last time.',
];

it('passes a model that does everything right', async () => {
  const { model, seen } = scripted(...good);
  expect(await runChats(api.url, model, BONUS_CHATS)).toBe(0);
  expect(seen).toHaveLength(good.length);
});

it('notices English answers and a missing second dish', async () => {
  const bad: Step[] = good.map((step) =>
    typeof step === 'string' ? 'Here is your food, enjoy it.' : step,
  );
  bad[2] = order(dosa, 1);
  expect(await runChats(api.url, scripted(...bad).model, BONUS_CHATS)).toBeGreaterThan(5);
});
