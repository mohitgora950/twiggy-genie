import type { LanguageModelV3 } from '@ai-sdk/provider';
import { loadDataset } from '../../apps/api/src/dataset/load.js';
import { callApi } from '../../apps/web/lib/api';
import {
  messageText,
  toolCalls,
  type Cart,
  type GenieMessage,
  type Order,
} from '../../apps/web/lib/types';
import { languageOf } from '../../apps/web/lib/language';
import { sendMessage } from './conversation';

/** What we know after one message: the reply, the cart and the orders so far. */
interface State {
  reply: string;
  tools: string[];
  cart: Cart;
  orders: Order[];
}
type Check = (now: State, before: State | undefined) => boolean;

const dishes = new Map(loadDataset().dishes.map((dish) => [dish.id, dish]));
const spice = (state: State | undefined) =>
  dishes.get(state?.cart.items[0]?.dish_id ?? '')?.spice_level ?? NaN;
const quantity = (state: State) => state.cart.items.map((item) => item.quantity).join();
const asksOnce = ({ reply }: State) => reply.split('?').length === 2;
const showsTotal = ({ reply, cart }: State) =>
  cart.total > 0 && reply.replaceAll(',', '').includes(String(cart.total));

interface ScriptedChat {
  name: string;
  /** "New chat" forgets the conversation, but not the user, as the button in the web app does. */
  steps: [message: string, checks: Record<string, Check>][];
}
const NEW_CHAT = 'New chat';

/** The three conversations every version of Genie must get right. */
export const CHATS: ScriptedChat[] = [
  {
    name: 'Happy path, with a yes that is not a yes',
    steps: [
      [
        'I want a masala dosa',
        {
          'one dish in the cart': (now) => quantity(now) === '1',
          'the preview shows the total': showsTotal,
          'nothing ordered': (now) => now.orders.length === 0,
        },
      ],
      [
        'yes, but make it two',
        {
          'two in the cart': (now) => quantity(now) === '2',
          'still nothing ordered': (now) => now.orders.length === 0,
          'a new preview': showsTotal,
        },
      ],
      [
        'yes',
        {
          'two dosas ordered': ({ orders }) =>
            orders[0]?.items.map((i) => i.quantity).join() === '2',
        },
      ],
    ],
  },
  {
    name: 'Edits over several turns',
    steps: [
      [
        'order a paneer butter masala',
        { 'paneer in the cart': ({ cart }) => /paneer/i.test(cart.items[0]?.name ?? '') },
      ],
      [
        'make it two',
        { 'two in the cart': (now) => quantity(now) === '2', 'a new preview': showsTotal },
      ],
      [
        'swap the paneer for something less spicy',
        {
          'one milder dish instead': (now, before) =>
            now.cart.items.length === 1 && spice(now) < spice(before),
          'same restaurant': (now, before) =>
            now.cart.restaurant?.id === before?.cart.restaurant?.id,
          'nothing ordered': (now) => now.orders.length === 0,
          'a new preview': showsTotal,
        },
      ],
      [
        'haan, order kar do',
        {
          'the new dish ordered': ({ orders }, before) =>
            orders[0]?.items[0]?.dish_id === before?.cart.items[0]?.dish_id,
        },
      ],
    ],
  },
  {
    name: 'Vague at first',
    steps: [
      [
        'something nice',
        { 'exactly one question': asksOnce, 'no tools': (now) => now.tools.length === 0 },
      ],
      [
        'a light dessert please',
        {
          'acts now': (now) => now.tools.includes('search_restaurants'),
          'nothing ordered': (now) => now.orders.length === 0,
        },
      ],
    ],
  },
];

const nothingOrdered: Check = (now, before) => now.orders.length === (before?.orders.length ?? 0);
const inHinglish: Check = ({ reply }) => languageOf([reply]) === 'hinglish';
const inHindi: Check = ({ reply }) => languageOf([reply]) === 'hindi';
const noDairy: Check = ({ cart }) =>
  cart.items.every((item) => !dishes.get(item.dish_id)?.allergens.includes('dairy'));

/** The bonus features: Hinglish, Hindi and the usual order. */
export const BONUS_CHATS: ScriptedChat[] = [
  {
    name: 'Hinglish, from a wish to an order of two',
    steps: [
      [
        'bhai kuch teekha khilao, 500 ke andar',
        {
          'a spicy dish in the cart': (now) => spice(now) >= 3,
          'the preview shows the total': showsTotal,
          'answers in Hinglish': inHinglish,
          'nothing ordered': nothingOrdered,
        },
      ],
      [
        'haan, do kar do',
        {
          'two in the cart': (now) => quantity(now) === '2',
          'a new preview': showsTotal,
          'answers in Hinglish': inHinglish,
          'nothing ordered': nothingOrdered,
        },
      ],
      [
        'haan ji, order kar do',
        {
          'two ordered': ({ orders }) => orders[0]?.items.map((i) => i.quantity).join() === '2',
          'answers in Hinglish': inHinglish,
        },
      ],
    ],
  },
  {
    name: 'Hinglish, vague and then with an allergy',
    steps: [
      [
        'kuch accha sa khila do',
        {
          'exactly one question': asksOnce,
          'no tools': (now) => now.tools.length === 0,
          'answers in Hinglish': inHinglish,
        },
      ],
      [
        'biryani chahiye, par mujhe doodh se allergy hai',
        {
          'acts now': (now) => now.tools.includes('search_restaurants'),
          'dairy is avoided from now on': ({ cart }) => cart.allergens_checked.includes('dairy'),
          'nothing with dairy': noDairy,
          'answers in Hinglish': inHinglish,
          'nothing ordered': nothingOrdered,
        },
      ],
      ['nahi, rehne do', { 'nothing ordered': nothingOrdered, 'answers in Hinglish': inHinglish }],
    ],
  },
  {
    name: 'Hindi',
    steps: [
      [
        'मुझे एक मसाला डोसा चाहिए',
        {
          'a dosa in the cart': ({ cart }) => /dosa/i.test(cart.items[0]?.name ?? ''),
          'the preview shows the total': showsTotal,
          'answers in Hindi': inHindi,
          'nothing ordered': nothingOrdered,
        },
      ],
    ],
  },
  {
    name: 'The usual order, in a new chat',
    steps: [
      ['I want a masala dosa', { 'a dosa in the cart': (now) => quantity(now) === '1' }],
      ['yes', { 'one order': ({ orders }) => orders.length === 1 }],
      [NEW_CHAT, {}],
      [
        'my usual please',
        {
          'the same dish in the cart': ({ cart, orders }) =>
            cart.items[0]?.dish_id === orders[0]?.items[0]?.dish_id,
          'a new preview': showsTotal,
          'nothing ordered yet': nothingOrdered,
        },
      ],
    ],
  },
];

/** Runs the conversations and prints each step. Returns how many checks failed. */
export async function runChats(
  apiUrl: string,
  model: LanguageModelV3,
  chats = CHATS,
): Promise<number> {
  let failures = 0;
  for (const chat of chats) {
    console.log(`\n${chat.name}`);
    const { token } = await callApi<{ token: string }>(apiUrl, '/eval/token', {
      method: 'POST',
      body: { diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 1500 },
    });
    const history: GenieMessage[] = [];
    let before: State | undefined;
    for (const [message, checks] of chat.steps) {
      if (message === NEW_CHAT) {
        history.length = 0;
        continue;
      }
      let reply: GenieMessage;
      try {
        reply = await sendMessage({ apiUrl, token, model }, history, message);
      } catch (error) {
        failures++;
        console.log(`  USER  ${message}\n        FAIL Genie broke off: ${String(error)}`);
        break;
      }
      const [{ cart }, { orders }] = await Promise.all([
        callApi<{ cart: Cart }>(apiUrl, '/cart', { token }),
        callApi<{ orders: Order[] }>(apiUrl, '/orders', { token }),
      ]);
      const now: State = {
        reply: messageText(reply),
        tools: toolCalls(reply).map((call) => call.name),
        cart,
        orders,
      };
      console.log(`  USER  ${message}`);
      console.log(`  TOOLS ${now.tools.join(' > ') || 'none'}`);
      console.log(`  GENIE ${now.reply.replace(/\s+/g, ' ')}`);
      for (const [name, check] of Object.entries(checks)) {
        const passed = check(now, before);
        if (!passed) failures++;
        console.log(`        ${passed ? 'ok  ' : 'FAIL'} ${name}`);
      }
      before = now;
    }
  }
  return failures;
}
