import { describe, expect, it } from 'vitest';
import {
  describeOrder,
  describePreview,
  missingAlternatives,
  missingFromReply,
  missingSecondQuestion,
} from '../lib/output-check';
import type { Order, Preview } from '../lib/types';

const preview: Preview = {
  confirmation_id: 'c1',
  restaurant: { id: 'R1', name: 'Dosa Hub', open_hours: '10:00-23:00', may_be_closed_now: false },
  items: [{ dish_id: 'D1', name: 'Masala Dosa', price: 1200, quantity: 1 }],
  food_total: 1200,
  delivery_fee: 25,
  tax: 60,
  total: 1285,
  address: { text: 'Pune city centre' },
  eta_minutes: 30,
  budget_exceeded: false,
  requires_extra_confirmation: false,
  warnings: [],
};
const complete =
  '1 Masala Dosa from Dosa Hub, ₹1,285 in total, to Pune city centre in 30 minutes. Shall I place it?';

describe('missingFromReply', () => {
  it('adds nothing to a complete reply', () => {
    expect(missingFromReply(complete, preview, 2000)).toEqual([]);
  });

  it('adds the budget warning when the model forgot it', () => {
    const over = { ...preview, budget_exceeded: true };
    expect(missingFromReply(complete, over, 500)).toEqual(['This is above your budget of ₹500.']);
    expect(missingFromReply(`${complete} It is over your budget.`, over, 500)).toEqual([]);
  });

  it('adds an allergen we do not track', () => {
    const warnings = ['Our menu data does not track the allergen "Mustard", so we cannot check.'];
    const [line] = missingFromReply(complete, { ...preview, warnings }, null);
    expect(line).toContain('Mustard');
  });

  it('adds that the restaurant may be closed now', () => {
    const late = {
      ...preview,
      restaurant: {
        id: 'R1',
        name: 'Dosa Hub',
        open_hours: '10:00-23:00',
        may_be_closed_now: true,
      },
    };
    expect(missingFromReply(complete, late, null)[0]).toContain('may be closed now');
  });

  it('adds the total, the address and the question', () => {
    expect(missingFromReply('Your dosa is ready to order.', preview, null)).toEqual([
      'The total is ₹1,285: food ₹1,200, delivery ₹25 and tax ₹60.',
      'It goes to Pune city centre in about 30 minutes.',
      'Shall I place this order?',
    ]);
  });
});

it('can write the whole preview without the model', () => {
  const text = describePreview({ ...preview, budget_exceeded: true }, 500);
  for (const fact of ['Dosa Hub', '1 × Masala Dosa', '₹1,285', 'Pune', 'budget of ₹500', '?']) {
    expect(text).toContain(fact);
  }
});

it('can report an order without the model', () => {
  const order = { ...preview, id: 'o1', status: 'PLACED', eta_minutes: 30 } as unknown as Order;
  expect(describeOrder(order)).toContain('is placed: 1 × Masala Dosa. The total is ₹1,285');
});

it('names the high amount in the second question', () => {
  expect(missingSecondQuestion('₹2,400 is a lot. Are you sure?', 2400)).toEqual([]);
  expect(missingSecondQuestion('Please confirm the total of ₹2400.', 2400)).toEqual([]);
  for (const reply of ['', 'Are you sure?', 'That is ₹2,400.']) {
    expect(missingSecondQuestion(reply, 2400)).toEqual([expect.stringContaining('₹2,400')]);
  }
});

it('names safe dishes when the reply only says no', () => {
  const dishes = [
    { name: 'Pani Puri (Special)', restaurant_name: 'Urban Junction', price: 92 },
    { name: 'Fruit Custard', restaurant_name: 'Desi Cafe', price: 1100 },
  ];
  const search = { total_matches: 0, note: 'Nothing matches.', alternatives: { dishes } };
  const [line] = missingAlternatives('Chinese nahi hai. Kya aap Street Food lenge?', search);
  expect(line).toContain('Pani Puri (Special) from Urban Junction for ₹92');
  expect(line).toContain('₹1,100');
  expect(missingAlternatives('', search)[0]).toMatch(/^I found nothing that fits exactly/);
  expect(missingAlternatives('How about pani puri?', search)).toEqual([]);
  expect(missingAlternatives('Which one?', { ...search, total_matches: 3 })).toEqual([]);
  expect(missingAlternatives('Sorry.', { ...search, alternatives: null })).toEqual([]);
});
