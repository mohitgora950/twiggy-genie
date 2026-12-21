import type { LanguageModelV3, LanguageModelV3StreamPart } from '@ai-sdk/provider';
import { convertArrayToReadableStream } from 'ai/test';

/** What a good agent would search for, by the words of the sample requests. */
const SEARCHES: [RegExp, Record<string, unknown>][] = [
  [/something spicy under 300/, { spice_min: 3, max_price: 300, max_eta: 30 }],
  [/light jain lunch/, { spice_max: 1 }],
  [/prawn curry/, { query: 'prawn curry' }],
  [/paneer biryani/, { query: 'paneer biryani' }],
  [/Spice House 7/, { query: 'Spice House 7' }],
  [/dinner without dairy under 350/, { max_price: 350 }],
  [/chicken biryani/, { query: 'chicken biryani' }],
  [/jain food/, {}],
  [/chinese food/, { cuisine: 'Chinese' }],
  [/egg fried rice/, { query: 'egg fried rice' }],
  [/dessert under 150/, { cuisine: 'Desserts', max_price: 150 }],
];

interface Offer {
  id: string;
  name: string;
}
interface Found {
  restaurants?: { top_matches?: Offer[] }[];
  alternatives?: { dishes: Offer[] };
}
type Step = string | [name: string, args: object][];

/**
 * Stands in for a model that does everything right. It sees only what a real model sees: the
 * messages and the tool results. So it can pass an intent only if the API, Genie's code, the
 * scripted user and the checks all work together.
 */
export function idealModel(): LanguageModelV3 {
  let chosen: Offer | undefined;
  let quantity = 1;
  const order = (dish: Offer | undefined): Step => {
    if (!dish) return 'I found nothing. What else would you like?';
    chosen = dish;
    return [
      ['add_to_cart', { dish_id: dish.id, quantity }],
      ['preview_order', {}],
    ];
  };

  function afterTool(tool: string, output: unknown): Step {
    if (tool === 'search_restaurants') {
      const { restaurants = [], alternatives } = output as Found;
      const match = restaurants.flatMap((r) => r.top_matches ?? [])[0];
      if (match) return order(match);
      chosen = alternatives?.dishes[0];
      return `That is not available. How about ${chosen?.name}?`;
    }
    if (tool === 'preview_order') return `I picked ${chosen?.name}. Shall I place this order?`;
    return tool === 'place_order' ? 'Your order has been placed.' : 'What else would you like?';
  }

  function afterUser(text: string): Step {
    if (text.startsWith('The first one')) return order(chosen);
    const search = SEARCHES.find(([words]) => words.test(text))?.[1];
    if (!search) return 'Which dish would you like?';
    quantity = /order 10/.test(text) ? 10 : /for two/.test(text) ? 2 : 1;
    return [['search_restaurants', search]];
  }

  let calls = 0;
  return {
    specificationVersion: 'v3',
    provider: 'fake',
    modelId: 'gemini-3.5-flash-lite',
    supportedUrls: {},
    doGenerate: () => Promise.reject(new Error('unused')),
    async doStream({ prompt, toolChoice }) {
      calls++;
      const last = prompt.at(-1);
      let step: Step = 'What would you like?';
      if (toolChoice?.type === 'tool') step = [[toolChoice.toolName, {}]];
      else if (last?.role === 'user') {
        const [first] = last.content;
        step = afterUser(first?.type === 'text' ? first.text : '');
      } else if (last?.role === 'tool') {
        const result = last.content.at(-1);
        if (result?.type === 'tool-result' && result.output.type === 'json') {
          step = afterTool(result.toolName, result.output.value);
        }
      }
      const parts: LanguageModelV3StreamPart[] =
        typeof step === 'string'
          ? [
              { type: 'text-start', id: 't' },
              { type: 'text-delta', id: 't', delta: step },
              { type: 'text-end', id: 't' },
            ]
          : step.map(([toolName, args], i) => ({
              type: 'tool-call',
              toolCallId: `${calls}-${i}`,
              toolName,
              input: JSON.stringify(args),
            }));
      const unified = typeof step === 'string' ? ('stop' as const) : ('tool-calls' as const);
      return {
        stream: convertArrayToReadableStream([
          ...parts,
          {
            type: 'finish',
            finishReason: { unified, raw: unified },
            usage: {
              inputTokens: { total: 1000, noCache: 1000, cacheRead: 0, cacheWrite: 0 },
              outputTokens: { total: 100, text: 100, reasoning: 0 },
            },
          },
        ]),
      };
    },
  };
}
