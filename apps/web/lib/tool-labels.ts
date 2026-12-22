import { rupees } from './client';
import { STAGES } from './live-order';
import {
  isToolError,
  type Cart,
  type Order,
  type Preview,
  type SearchResult,
  type ToolCall,
} from './types';

export type CallState = 'running' | 'done' | 'failed';

interface Label {
  title: string;
  /** What Genie asked for, in words. */
  detail: string;
  /** What came back, in words. Empty while the tool runs. */
  result: string;
}

const titles = (running: string, done: string, failed: string) => ({ running, done, failed });
/** "Placed the order" must never stand next to an order that was refused. */
const TITLES: Record<string, Record<CallState, string>> = {
  search_restaurants: titles(
    'Searching restaurants',
    'Searched restaurants',
    'Could not search restaurants',
  ),
  get_menu: titles('Reading a menu', 'Read a menu', 'Could not read the menu'),
  add_to_cart: titles('Changing the cart', 'Changed the cart', 'Did not change the cart'),
  view_cart: titles('Checking the cart', 'Checked the cart', 'Could not check the cart'),
  preview_order: titles('Checking the price', 'Checked the price', 'Could not check the price'),
  place_order: titles('Placing the order', 'Placed the order', 'Did not place the order yet'),
  track_order: titles('Checking the order', 'Checked the order', 'Could not check the order'),
  cancel_order: titles('Cancelling the order', 'Cancelled the order', 'Did not cancel the order'),
};

function describeFilters(input: Record<string, unknown>): string {
  const { query, cuisine, max_price, max_eta, spice_min, spice_max, veg_only } = input;
  return [
    query && `“${String(query)}”`,
    cuisine && String(cuisine),
    max_price && `up to ₹${String(max_price)}`,
    max_eta && `within ${String(max_eta)} min`,
    spice_min && `spice ${String(spice_min)} or more`,
    spice_max !== undefined && `spice ${String(spice_max)} or less`,
    veg_only && 'vegetarian',
  ]
    .filter(Boolean)
    .join(', ');
}

function describeResult(name: string, output: unknown): string {
  if (isToolError(output)) {
    // The other messages help a person too. This one tells an assistant what to send next.
    return output.error.code === 'HIGH_VALUE_NEEDS_USER_CONFIRMATION'
      ? 'The total is above ₹2,000, so Genie asks you once more'
      : output.error.message;
  }
  switch (name) {
    case 'search_restaurants': {
      const { total_matches, note } = output as SearchResult;
      return note ?? `${total_matches} ${total_matches === 1 ? 'restaurant' : 'restaurants'} found`;
    }
    case 'get_menu': {
      const { restaurant, dishes } = output as {
        restaurant: { name: string };
        dishes: { safe_for_you: boolean }[];
      };
      const safe = dishes.filter((dish) => dish.safe_for_you).length;
      return `${restaurant.name}: ${safe} of ${dishes.length} dishes are safe for you`;
    }
    case 'add_to_cart':
    case 'view_cart': {
      const { items, total } = output as Cart;
      if (items.length === 0) return 'The cart is empty';
      return `${items.map((item) => `${item.quantity} × ${item.name}`).join(', ')}, ${rupees(total)}`;
    }
    case 'preview_order':
      return `${rupees((output as Preview).total)} in total`;
    default: {
      const { status } = output as Order;
      if (status === 'CANCELLED') return 'Cancelled';
      return STAGES.find(([stage]) => stage === status)?.[1] ?? '';
    }
  }
}

/** Turns a tool call into words that a person who does not write code can follow. */
export function labelFor({ name, input, output }: ToolCall, state: CallState): Label {
  return {
    title: TITLES[name]?.[state] ?? name,
    detail: describeFilters(input),
    result: output === undefined ? '' : describeResult(name, output),
  };
}
