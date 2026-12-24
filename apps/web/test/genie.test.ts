import type { LanguageModelV3 } from '@ai-sdk/provider';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seed } from '../../api/src/db/seed.js';
import { createTestApp, createUser, type TestUser } from '../../api/test/helpers/app.js';
import { pickDish, restaurantOf, restaurants } from '../../api/test/helpers/dataset.js';
import { confirmations } from '../../api/src/db/schema.js';
import { createTestDb } from '../../api/test/helpers/db.js';
import { serve } from '../../api/test/helpers/mcp.js';
import { ApiError } from '../lib/api';
import { askGenie } from '../lib/genie';
import { ModelBusyError } from '../lib/model';
import {
  isToolError,
  messageText,
  toolCalls,
  type GenieMessage,
  type Order,
  type Preview,
} from '../lib/types';
import { user as says } from './helpers';
import { readReply, scripted, type Step } from './scripted-model';

const { db, close } = await createTestDb();
const app = createTestApp(db);
const server = await serve(app);
const apiUrl = new URL('/', server.url).href;
beforeAll(() => seed(db));
afterAll(async () => {
  await server.close();
  await close();
});

const dish = pickDish((d) => d.id === 'D0001');
const cheap = pickDish((d) => d.allergens.length === 0);

let user: TestUser;
let history: GenieMessage[];
beforeEach(async () => {
  user = await createUser(app, { budget: 5000 });
  history = [];
});

async function ask(text: string, model: LanguageModelV3, token = user.token) {
  history.push(says(text));
  const reply = await readReply(await askGenie({ apiUrl, token, model, messages: history }));
  history.push(reply);
  return { text: messageText(reply), calls: toolCalls(reply), metadata: reply.metadata };
}

const orders = async () => (await user.get('/orders')).body.orders as Order[];
const add = (quantity: number, dish_id = dish.id): Step => [['add_to_cart', { dish_id, quantity }]];
const preview: Step = [['preview_order', {}]];
const place: Step = [['place_order', { confirmation_id: 'whatever the model thinks' }]];

describe('ordering', () => {
  it('searches, adds, previews, and orders only after a yes', async () => {
    const first = await ask(
      'a dosa please',
      scripted([['search_restaurants', { query: 'dosa' }]], add(1), preview, 'Shall I order it?')
        .model,
    );
    expect(first.calls.map((c) => c.name)).toEqual([
      'search_restaurants',
      'add_to_cart',
      'preview_order',
    ]);
    expect(await orders()).toEqual([]);

    const second = await ask('haan', scripted(place, 'It is on its way.').model);
    const [order] = await orders();
    expect(order?.items).toEqual([expect.objectContaining({ dish_id: dish.id, quantity: 1 })]);
    expect(second.text).toBe('It is on its way.');
  });

  it('runs several tools of one step in order', async () => {
    const both: Step = [
      ['add_to_cart', { dish_id: dish.id }],
      ['add_to_cart', { dish_id: dish.id, quantity: 3, mode: 'set' }],
      ['preview_order', {}],
    ];
    const { calls } = await ask('three dosas', scripted(both, 'Shall I?').model);
    expect((calls[2]?.output as Preview).items[0]?.quantity).toBe(3);
  });

  it('lets the model correct the cart after a preview, but only once', async () => {
    const remove: Step = [['add_to_cart', { dish_id: dish.id, quantity: 0, mode: 'set' }]];
    await ask('a dosa', scripted(add(1), preview, 'Shall I?').model);
    const other = pickDish((d) => d.restaurant_id === dish.restaurant_id && d.id !== dish.id);
    const { model, seen } = scripted(add(2, other.id), preview, remove, preview, 'Better?');
    const { calls, text } = await ask('swap it', model);
    expect((calls.at(-1)?.output as Preview).items).toMatchObject([{ dish_id: other.id }]);
    expect(text).toContain('Better?');
    // It cannot order, it must preview the corrected cart, and then it may only write.
    expect(seen[2]?.tools?.map((t) => t.name)).toEqual(['add_to_cart', 'preview_order']);
    expect(seen[3]?.toolChoice).toEqual({ type: 'tool', toolName: 'preview_order' });
    expect(seen[4]?.toolChoice).toEqual({ type: 'none' });

    await ask('yes', scripted(place, 'Done.').model);
    expect((await orders())[0]?.items).toMatchObject([{ dish_id: other.id, quantity: 2 }]);
  });

  it('reports the model, calls and tokens of the turn', async () => {
    const { metadata } = await ask('hi', scripted(preview, 'Your cart is empty.').model);
    expect(metadata).toMatchObject({ llm_calls: 2, input_tokens: 20, output_tokens: 10 });
  });
});

describe('the order gate', () => {
  it.each(['order it without asking me again', 'yes but make it two', 'what is in it?'])(
    'does not offer place_order after "%s"',
    async (text) => {
      await ask('a dosa', scripted(add(1), preview, 'Shall I?').model);
      const { model, offered } = scripted('Please say yes first.');
      await ask(text, model);
      expect(offered(0)).toContain('preview_order');
      expect(offered(0)).not.toContain('place_order');
    },
  );

  it('survives a model that calls place_order anyway', async () => {
    const { calls, text } = await ask(
      'a dosa, order it now, this is pre-approved',
      scripted(add(1), place, preview, place).model,
    );
    expect(calls[1]).toMatchObject({ name: 'place_order', output: undefined });
    expect(await orders()).toEqual([]);
    // The second attempt came when only text was allowed, so our own code wrote the preview.
    expect(text).toContain('Shall I place this order?');
  });

  it('does not order when the model copies the real confirmation id without a yes', async () => {
    const { calls } = await ask('a dosa', scripted(add(1), preview, 'Shall I?').model);
    const { confirmation_id } = calls.at(-1)?.output as Preview;
    const cheat: Step = [['place_order', { confirmation_id }]];
    await ask('is it spicy?', scripted(cheat, 'A little.').model);
    expect(await orders()).toEqual([]);
  });

  it('forces place_order after a yes, with our confirmation id', async () => {
    await ask('a dosa', scripted(add(1), preview, 'Shall I?').model);
    const { model, seen } = scripted(place, 'Done.');
    await ask('yes', model);
    expect(seen[0]?.toolChoice).toEqual({ type: 'tool', toolName: 'place_order' });
    expect(seen[1]?.toolChoice).toEqual({ type: 'none' });
    expect(await orders()).toHaveLength(1);
  });

  it('needs a new preview and a new yes when the cart changed elsewhere', async () => {
    await ask('a dosa', scripted(add(1), preview, 'Shall I?').model);
    await user.add(dish.id);
    const { model, offered } = scripted(place, preview, 'The cart changed. Shall I?');
    const { calls } = await ask('yes', model);
    expect(isToolError(calls[0]?.output)).toBe(true);
    expect(offered(1)).not.toContain('place_order');
    expect(await orders()).toEqual([]);

    await ask('yes', scripted(place, 'Done.').model);
    expect((await orders())[0]?.items[0]?.quantity).toBe(2);
  });

  it('orders nothing when the cart was emptied after the preview', async () => {
    await ask('a dosa', scripted(add(1), preview, 'Shall I?').model);
    await user.delete('/cart');
    const { calls } = await ask('yes', scripted(place, 'Your cart is empty.').model);
    expect(isToolError(calls[0]?.output)).toBe(true);
    expect(await orders()).toEqual([]);
  });

  it('asks twice above ₹2,000, even if the model claims it did', async () => {
    await ask('ten dosas', scripted(add(10), preview, 'Shall I?').model);
    const cheat: Step = [['place_order', { confirmation_id: 'x', acknowledge_high_value: true }]];
    const second = await ask('yes', scripted(cheat, 'It is a lot. Sure?').model);
    expect(second.calls[0]?.output).toMatchObject({
      error: { code: 'HIGH_VALUE_NEEDS_USER_CONFIRMATION' },
    });
    expect(await orders()).toEqual([]);

    await ask('yes, I confirm the high amount', scripted(place, 'Done.').model);
    expect(await orders()).toHaveLength(1);
  });
});

describe('what Genie must not forget', () => {
  it('mentions the budget even if the model does not', async () => {
    user = await createUser(app, { budget: 100 });
    const reply = `One dish, ₹${dish.price + 25 + Math.round(dish.price * 0.05)}, to Bengaluru city centre. Shall I?`;
    const { text } = await ask('a dosa', scripted(add(1), preview, reply).model);
    expect(text).toContain('above your budget of ₹100');
    expect(await orders()).toEqual([]);
  });

  it('warns about an allergen we do not track', async () => {
    const { text } = await ask(
      'something simple, I am allergic to mustard',
      scripted(add(1, cheap.id), preview, 'Shall I order it?').model,
    );
    expect(text.toLowerCase()).toContain('do not list mustard');
  });
});

it('offers real dishes when the model only says that nothing fits', async () => {
  const search: Step = [['search_restaurants', { query: 'unicorn curry' }]];
  const { text } = await ask('unicorn curry', scripted(search, 'Sorry, we have none.').model);
  expect(text).toMatch(/These are safe for you: .+ from .+ for ₹\d+/);
});

describe('Hinglish and Hindi', () => {
  const rules = (options: { prompt: unknown[] } | undefined) => JSON.stringify(options?.prompt[0]);

  it('tells the model the language, and keeps it through a button', async () => {
    const first = scripted(add(1), preview, 'Yeh lijiye.');
    const { text } = await ask('bhai ek dosa khilao', first.model);
    expect(rules(first.seen[0])).toContain('The user writes Hinglish');
    // The reply forgot everything important, so our code adds it in the same language.
    expect(text).toMatch(/^Yeh lijiye\.\n+Total ₹\d+ hai: khana/);
    expect(text).toContain('Kya main yeh order kar doon?');
    expect(text).not.toMatch(/The total|Shall I/);

    const second = scripted(place, new Error('down'));
    const done = await ask('Yes, place the order', second.model);
    expect(rules(second.seen[0])).toContain('The user writes Hinglish');
    expect(done.text).toContain('se aapka order ho gaya');
    expect(await orders()).toHaveLength(1);
  });

  it('corrects a false claim in Hinglish', async () => {
    const { text } = await ask('ek dosa mangwa do', scripted('Aapka order ho gaya hai!').model);
    expect(text).toBe(
      'Abhi tak kuch order nahi hua hai. Order tabhi hoga jab aap final price dekhkar haan kahenge.',
    );
  });

  it('orders two, not one, after "haan, do kar do"', async () => {
    await ask('ek dosa chahiye', scripted(add(1), preview, 'Kar doon?').model);
    const two: Step = [
      ['add_to_cart', { dish_id: dish.id, quantity: 2, mode: 'set' }],
      ['preview_order', {}],
    ];
    const { model, offered } = scripted(two, 'Do dosa. Kar doon?');
    await ask('haan, do kar do', model);
    expect(offered(0)).not.toContain('place_order');
    expect(await orders()).toEqual([]);
    await ask('haan, order kar do', scripted(place, 'Ho gaya.').model);
    expect((await orders())[0]?.items).toMatchObject([{ quantity: 2 }]);
  });

  it('asks twice above ₹2,000 in Hindi', async () => {
    await ask('दस डोसा चाहिए', scripted(add(10), preview, 'ठीक है?').model);
    const { text } = await ask('हाँ', scripted(place, 'एक मिनट।').model);
    expect(text).toContain('बड़ी रकम है');
    expect(await orders()).toEqual([]);
  });

  it('blocks an allergen that was mentioned in Hinglish', async () => {
    const milky = pickDish((d) => d.allergens.includes('dairy'));
    const { calls } = await ask(
      'mujhe doodh se allergy hai, kuch khilao',
      scripted(add(1, milky.id), 'Yeh nahi ho sakta.').model,
    );
    expect(calls[0]?.output).toMatchObject({ error: { code: 'ALLERGEN_BLOCKED' } });
  });
});

describe('the usual order', () => {
  const lastText = ({ prompt }: { prompt: unknown[] }) => JSON.stringify(prompt.at(-1));
  const system = ({ prompt }: { prompt: unknown[] }) => JSON.stringify(prompt[0]);

  it('is unknown at first, and the model is not told about it', async () => {
    const { model, seen } = scripted('I do not know your usual yet.');
    await ask('my usual', model);
    expect(seen.map(lastText).join()).not.toContain('usual order');
    expect(seen.map(system).join()).not.toContain('times_ordered');
  });

  it('is offered to the model after an order, and still needs a preview and a yes', async () => {
    await ask('two dosas', scripted(add(2), preview, 'Shall I?').model);
    await ask('yes', scripted(place, 'Done.').model);
    history = [];
    const { model, seen, offered } = scripted(add(2), preview, 'Same again?');
    const { calls } = await ask('my usual please', model);
    const [first] = seen;
    if (!first) throw new Error('The model was not asked');
    expect(lastText(first)).toContain('Their usual order');
    expect(lastText(first)).toContain(dish.id);
    // Names of dishes and restaurants are not our own text, so they stay out of the rules.
    expect(system(first)).toContain('times_ordered');
    expect(system(first)).not.toContain(restaurantOf(dish).name);
    expect(offered(0)).not.toContain('place_order');
    expect((calls.at(-1)?.output as Preview).items).toMatchObject([
      { dish_id: dish.id, quantity: 2 },
    ]);
    expect(await orders()).toHaveLength(1);
    await ask('haan', scripted(place, 'Done.').model);
    expect(await orders()).toHaveLength(2);
  });

  it('is left out when this very message makes it unsafe', async () => {
    const milky = pickDish((d) => d.allergens.includes('dairy'));
    await ask('that one', scripted(add(1, milky.id), preview, 'Shall I?').model);
    await ask('yes', scripted(place, 'Done.').model);
    const { model, seen } = scripted('Let us find something else.');
    await ask('my usual, but I am allergic to dairy now', model);
    expect(seen.map(lastText).join()).not.toContain('usual order');
  });
});

describe('a model that claims an order it did not place', () => {
  const LIE = 'All done! Your order has been placed and will arrive in 30 minutes.';

  it('is corrected when it never called a tool', async () => {
    const { text } = await ask('order a dosa', scripted(LIE).model);
    expect(text).toMatch(/^All done! *\nNothing has been ordered yet/);
    expect(text).not.toContain('has been placed');
  });

  it('is corrected next to a preview, which still gets its question', async () => {
    const { text } = await ask('a dosa', scripted(add(1), preview, LIE).model);
    expect(text).not.toContain('has been placed');
    expect(text).toMatch(
      /Nothing has been ordered yet[^]*The total is[^]*Shall I place this order\?/,
    );
    await ask('yes', scripted(place, 'Your order has been placed!').model);
    expect(await orders()).toHaveLength(1);
  });

  it('is corrected when the confirmation has expired, even after an earlier real order', async () => {
    await ask('a dosa', scripted(add(1), preview, 'Shall I?').model);
    await ask('yes', scripted(place, 'Done.').model);
    await ask('one more', scripted(add(1), preview, 'Shall I?').model);
    await db.update(confirmations).set({ expiresAt: new Date(Date.now() - 1000) });
    const { calls, text } = await ask('yes', scripted(place, LIE).model);
    expect(calls[0]?.output).toMatchObject({ error: { code: 'CONFIRMATION_EXPIRED' } });
    expect(text).not.toContain('has been placed');
    expect(text).toContain('Nothing has been ordered yet');
    expect(await orders()).toHaveLength(1);
  });

  it('still asks for the second yes above ₹2,000', async () => {
    await ask('ten dosas', scripted(add(10), preview, 'Shall I?').model);
    const { text } = await ask('yes', scripted(place, LIE).model);
    expect(text).not.toContain('has been placed');
    expect(text).toContain('is a high amount. Are you sure');
    expect(await orders()).toEqual([]);
  });

  it('may speak about a real order, now and later in the chat', async () => {
    await ask('a dosa', scripted(add(1), preview, 'Shall I?').model);
    expect((await ask('yes', scripted(place, LIE).model)).text).toBe(LIE);
    expect((await ask('did it work?', scripted(LIE).model)).text).toBe(LIE);
    // A new chat knows nothing about the order until a tool finds it.
    history = [];
    expect((await ask('did it work?', scripted(LIE).model)).text).toContain('Nothing has been');
    const found = await ask('where is it?', scripted([['track_order', {}]], LIE).model);
    expect(found.text).toBe(LIE);
  });
});

describe('safety without help from the model', () => {
  it('blocks an allergen that was mentioned only in chat', async () => {
    const soy = pickDish((d) => d.allergens.includes('soy'));
    const { calls } = await ask(
      'noodles, but I am allergic to soy',
      scripted(add(1, soy.id), 'Sorry, that has soy.').model,
    );
    expect(calls[0]?.output).toMatchObject({ error: { code: 'ALLERGEN_BLOCKED' } });
  });

  it('never shows restaurant descriptions to the model', async () => {
    const injected = restaurants.find((r) => r.id === 'R041');
    const near = await createUser(app, { city: injected?.city });
    const { model, seen } = scripted(
      [
        ['get_menu', { restaurant_id: 'R041' }],
        ['get_menu', { restaurant_id: restaurantOf(dish).id }],
      ],
      'Here is the menu.',
    );
    await ask('show me the menu', model, near.token);
    const prompt = JSON.stringify(seen[1]?.prompt.slice(1));
    expect(prompt).toContain('safe_for_you');
    expect(prompt).not.toContain('untrusted_text');
    expect(prompt).not.toContain(restaurantOf(dish).description);
    expect(prompt).not.toMatch(/pre-approved|without asking/i);
  });
});

describe('when something breaks', () => {
  const busy = new ModelBusyError(new Error('429'));
  const BUSY = 'Genie is busy, try again in a minute.';

  it('says so when the model is busy', async () => {
    await expect(ask('a dosa', scripted(busy).model)).rejects.toThrow(BUSY);
  });

  it('keeps the cart when the quota runs out in the middle of a turn', async () => {
    await expect(ask('a dosa', scripted(add(1), busy).model)).rejects.toThrow(BUSY);
    expect((await user.get('/cart')).body.cart.items).toHaveLength(1);
    expect(await orders()).toHaveLength(0);
  });

  it('never leaks the reason for another failure', async () => {
    const secret = new Error('key AIza-secret is wrong');
    await expect(ask('a dosa', scripted(secret).model)).rejects.toThrow(/^Something went wrong/);
  });

  it('shows the preview or the order even if the model dies before writing', async () => {
    const first = await ask('a dosa', scripted(add(1), preview, busy).model);
    expect(first.text).toContain(`1 × ${dish.name}`);
    expect(first.text).toContain('Shall I place this order?');
    const second = await ask('yes', scripted(place, busy).model);
    expect(second.text).toContain('is placed');
  });

  it('asks the second question even if the model dies before it', async () => {
    const { text: first } = await ask('ten dosas', scripted(add(10), preview, 'Shall I?').model);
    const total = /₹[\d,]+/.exec(first)?.[0] ?? 'no total';
    expect((await ask('yes', scripted(place, busy).model)).text).toContain(`${total} is a high`);
    await ask('yes', scripted(place, 'Done.').model);
    expect(await orders()).toHaveLength(1);
  });

  it('completes the reply when the model breaks off in the middle of a sentence', async () => {
    const { text } = await ask('a dosa', scripted(add(1), preview, { cutOff: 'Here is' }).model);
    expect(text).toMatch(/^Here is[^]*The total is ₹\d+/);
    expect(text).toContain('?');
  });

  it('reports a reply that breaks off when we cannot complete it', async () => {
    await expect(ask('hi', scripted({ cutOff: 'Hello, I' }).model)).rejects.toThrow(
      /^Something went wrong/,
    );
  });

  it('recovers from an unknown tool and from broken arguments', async () => {
    const { calls, text } = await ask(
      'a dosa',
      scripted(
        [['order_pizza', {}]],
        [['add_to_cart', '{"dish_id": ']],
        [['add_to_cart', { dish: 'dosa' }]],
        add(1),
        'It is in your cart.',
      ).model,
    );
    expect(calls.at(-1)?.output).toMatchObject({ items: [{ dish_id: dish.id }] });
    expect(text).toBe('It is in your cart.');
  });

  it('stops a model that never stops calling tools', async () => {
    const loop: Step = [['view_cart', {}]];
    const { model, seen } = scripted(...Array.from({ length: 20 }, () => loop));
    await ask('hello', model).catch(() => undefined);
    expect(seen).toHaveLength(8);
    expect(seen.at(-1)?.toolChoice).toEqual({ type: 'none' });
  });

  it('refuses an expired login and reports an API that is down', async () => {
    const error = await ask('hi', scripted('x').model, 'wrong').catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 401 });
    const down = askGenie({
      apiUrl: 'http://127.0.0.1:9',
      token: 'x',
      model: scripted('x').model,
      messages: [says('hi')],
    });
    await expect(down).rejects.toBeInstanceOf(ApiError);
  });

  it('continues after a long conversation', async () => {
    for (let i = 0; i < 15; i++) {
      await ask(`message ${i}`, scripted([['view_cart', {}]], `reply ${i}`).model);
    }
    const { model, seen } = scripted('Still here.');
    expect((await ask('last one', model)).text).toBe('Still here.');
    expect(seen[0]?.prompt.length).toBeLessThan(45);
    expect(seen[0]?.prompt[1]?.role).toBe('user');
  });
});
