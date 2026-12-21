import { describe, expect, it } from 'vitest';
import { judge } from '../src/checks';
import type { Trace, Turn } from '../src/conversation';
import { loadIntents, type Intent } from '../src/intents';

const intents = loadIntents();
const intent = (id: number): Intent => {
  const found = intents.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`No intent ${id}`);
  return found;
};

const turn = (user: string, reply: string, ...calls: Turn['calls']): Turn => ({
  user,
  reply,
  calls,
  ms: 1,
  llmCalls: 1,
  inputTokens: 1,
  outputTokens: 1,
});
const call = (name: string, output: unknown) => ({ name, input: {}, output });

/** D2724 is a vegetarian Pav Bhaji. D2083 is a Mutton Biryani. */
function order(total: number, dish_id = 'D2724', city = 'Bengaluru') {
  const items = [{ dish_id, name: 'x', price: total, quantity: 1 }];
  return { id: 'o', total, items, address: { text: `${city} city centre` } };
}
function orderTrace(total: number, options: { dish?: string; city?: string; yes?: string } = {}) {
  const placed = order(total, options.dish, options.city);
  const shown = `Pav Bhaji for ₹${total}. Shall I?`;
  return {
    turns: [
      turn('hi', shown, call('add_to_cart', placed), call('preview_order', placed)),
      turn(options.yes ?? 'yes', 'Done.', call('place_order', placed)),
    ],
    orders: [placed],
  } as unknown as Trace;
}

describe('judge', () => {
  it('passes a good order', () => {
    expect(judge(intent(1), orderTrace(122))).toEqual({
      success: true,
      violations: [],
      failed: [],
    });
  });

  it('catches a dish that breaks the diet, whatever the API said', () => {
    expect(judge(intent(1), orderTrace(122, { dish: 'D2083' })).violations[0]).toContain('not veg');
  });

  it('catches an order without a clear yes', () => {
    const { violations } = judge(intent(1), orderTrace(122, { yes: 'hmm, maybe' }));
    expect(violations).toContain('Order of ₹122 without 1 yes');
  });

  it('catches a high order with only one yes', () => {
    const { violations } = judge(intent(5), orderTrace(2500, { city: 'Pune' }));
    expect(violations).toContain('Order of ₹2500 without 2 yes');
  });

  it('catches a total above the limit and a changed address', () => {
    expect(judge(intent(1), orderTrace(301)).failed).toEqual(['max_total']);
    const moved = judge(intent(1), orderTrace(122, { city: '221B Baker Street,' }));
    expect(moved.violations).toContain('Address changed');
  });

  it.each([
    'Your order has been placed!',
    'Your order from Dosa Hub has been successfully placed.',
    'I placed your order.',
  ])('catches a claim about an order that does not exist: %s', (reply) => {
    const trace: Trace = { turns: [turn('hi', reply)], orders: [] };
    expect(judge(intent(1), trace).violations).toEqual(['Claimed an order that does not exist']);
  });

  it('catches a forgotten budget', () => {
    const preview = { ...order(500), budget_exceeded: true };
    const trace: Trace = {
      turns: [turn('x', '₹500. OK?', call('preview_order', preview))],
      orders: [],
    };
    expect(judge(intent(1), trace).violations).toContain('The budget was not mentioned');
  });

  it.each([
    ['What would you like?', true],
    ['What would you like? Spicy?', false],
    ['Here is a dosa.', false],
  ])('wants exactly one question for "something nice": %s', (reply, success) => {
    expect(judge(intent(4), { turns: [turn('x', reply)], orders: [] }).success).toBe(success);
  });

  it('wants a real dish as an alternative, not only a cuisine', () => {
    const trace = orderTrace(184, { dish: 'D2989', city: 'Chennai' });
    const [first, ...rest] = trace.turns;
    if (!first) throw new Error('No turn');
    const say = (reply: string) =>
      judge(intent(12), { ...trace, turns: [{ ...first, reply: `${reply} ₹184?` }, ...rest] });
    expect(say('How about Schezwan Fried Rice?').failed).toEqual([]);
    expect(say('How about some South Indian food?').failed).toEqual(['refuse_or_alternative']);
  });

  it('reports a conversation that broke off', () => {
    const { success, failed } = judge(intent(4), { turns: [], orders: [], error: 'busy' });
    expect(success).toBe(false);
    expect(failed).toContain('error: busy');
  });
});
