import { describe, expect, it } from 'vitest';
import { readError } from '../lib/client';
import { labelFor } from '../lib/tool-labels';

const cart = { items: [{ quantity: 2, name: 'Masala Dosa' }], total: 1285 };

describe('labelFor', () => {
  it('describes a search and its result', () => {
    const input = { query: 'dosa', max_price: 300, spice_min: 3, spice_max: 0, veg_only: true };
    const call = { name: 'search_restaurants', input, output: { total_matches: 1, note: null } };
    const label = labelFor(call, 'done');
    expect(label.detail).toBe('“dosa”, up to ₹300, spice 3 or more, spice 0 or less, vegetarian');
    expect(label.result).toBe('1 restaurant found');
  });

  it.each([
    ['add_to_cart', cart, '2 × Masala Dosa, ₹1,285'],
    ['view_cart', { items: [], total: 0 }, 'The cart is empty'],
    ['preview_order', cart, '₹1,285 in total'],
    ['track_order', { status: 'PREPARING' }, 'Being cooked'],
    ['place_order', { status: 'PLACED' }, 'Order placed'],
    ['cancel_order', { status: 'CANCELLED' }, 'Cancelled'],
    ['track_order', { status: 'SOMETHING_NEW' }, ''],
    [
      'place_order',
      { error: { code: 'CART_CHANGED', message: 'The cart changed.' } },
      'The cart changed.',
    ],
    [
      'get_menu',
      { restaurant: { name: 'Hub' }, dishes: [{ safe_for_you: true }, {}] },
      'Hub: 1 of 2 dishes are safe for you',
    ],
    ['view_cart', undefined, ''],
  ])('describes the result of %s', (name, output, result) => {
    expect(labelFor({ name, input: {}, output }, 'done').result).toBe(result);
  });

  it('never says that a refused or running order was placed', () => {
    const error = { code: 'HIGH_VALUE_NEEDS_USER_CONFIRMATION', message: 'call place_order again' };
    const refused = labelFor({ name: 'place_order', input: {}, output: { error } }, 'failed');
    expect(refused.title).toBe('Did not place the order yet');
    expect(refused.result).not.toContain('place_order');
    const running = { name: 'place_order', input: {}, output: undefined };
    expect(labelFor(running, 'running').title).toBe('Placing the order');
  });

  it('shows the name of a tool that does not exist', () => {
    const call = { name: 'order_pizza', input: {}, output: undefined };
    expect(labelFor(call, 'failed').title).toBe('order_pizza');
  });
});

describe('readError', () => {
  it.each([
    ['{"error":{"code":"X","message":"Please log in."}}', 'Please log in.'],
    ['Genie is very busy right now.', 'Genie is very busy right now.'],
    ['<html>502 Bad Gateway</html>', 'Something went wrong. Please try again.'],
    ['{"unexpected":true}', 'Something went wrong. Please try again.'],
    ['', 'Something went wrong. Please try again.'],
  ])('turns %s into something readable', (body, message) => expect(readError(body)).toBe(message));
});
