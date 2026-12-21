import { rupees } from './client';
import { isToolError, type Cart, type Order, type Preview, type ToolCall } from './types';

interface Label {
  title: string;
  /** What Genie asked for, in words. */
  detail: string;
  /** What came back, in words. Empty while the tool runs. */
  result: string;
}

const TITLES: Record<string, string> = {
  search_restaurants: 'Searched restaurants',
  get_menu: 'Read a menu',
  add_to_cart: 'Changed the cart',
  view_cart: 'Checked the cart',
  preview_order: 'Checked the price',
  place_order: 'Placed the order',
  track_order: 'Checked the order',
  cancel_order: 'Cancelled the order',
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
  if (isToolError(output)) return output.error.message;
  switch (name) {
    case 'search_restaurants': {
      const { total_matches, note } = output as { total_matches: number; note: string | null };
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
    default:
      return `Status: ${(output as Order).status}`;
  }
}

/** Turns a tool call into words that a person who does not write code can follow. */
export function labelFor({ name, input, output }: ToolCall): Label {
  return {
    title: TITLES[name] ?? name,
    detail: describeFilters(input),
    result: output === undefined ? '' : describeResult(name, output),
  };
}
