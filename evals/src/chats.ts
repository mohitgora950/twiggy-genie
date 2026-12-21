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

/** The three conversations every version of Genie must get right. */
const CHATS: { name: string; steps: [message: string, checks: Record<string, Check>][] }[] = [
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

/** Runs the conversations and prints each step. Returns how many checks failed. */
export async function runChats(apiUrl: string, model: LanguageModelV3): Promise<number> {
  let failures = 0;
  for (const chat of CHATS) {
    console.log(`\n${chat.name}`);
    const { token } = await callApi<{ token: string }>(apiUrl, '/eval/token', {
      method: 'POST',
      body: { diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 1500 },
    });
    const history: GenieMessage[] = [];
    let before: State | undefined;
    for (const [message, checks] of chat.steps) {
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
