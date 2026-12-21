import type { Database } from '../db/client.js';
import { findMentionedAllergens, untrackedWarnings } from '../domain/allergens.js';
import { MAX_QUANTITY, type AddItemInput } from '../domain/commerce.js';
import type { Point } from '../domain/delivery.js';
import { HIGH_VALUE_LIMIT, priceBreakdown } from '../domain/pricing.js';
import { blocksFor, type Guard } from '../domain/safety.js';
import { AppError, notFound, notInCart } from '../errors.js';
import {
  deleteLine,
  emptyCart,
  findCart,
  listLines,
  lockCart,
  saveAllergens,
  saveLine,
  setRestaurant,
  type Cart,
  type CartLine,
} from '../repositories/carts.js';
import { findDish, findRestaurant, type Restaurant } from '../repositories/catalog.js';
import type { User } from '../repositories/users.js';
import { blockedError, guardFor, rememberAllergens } from './guard.js';
import { restaurantView, travelTo } from './views.js';

export interface LoadedCart {
  cart: Cart | undefined;
  restaurant: Restaurant | undefined;
  lines: CartLine[];
  guard: Guard;
}

export async function loadCart(db: Database, user: User): Promise<LoadedCart> {
  const cart = await findCart(db, user.id);
  return {
    cart,
    restaurant: cart?.restaurantId ? await findRestaurant(db, cart.restaurantId) : undefined,
    lines: cart ? await listLines(db, cart.id) : [],
    guard: guardFor(user, cart),
  };
}

/** Throws if the restaurant cannot deliver to this user. */
export function checkRestaurant(user: User, restaurant: Restaurant): void {
  if (restaurant.city !== user.city) {
    const message = `${restaurant.name} is in ${restaurant.city} and does not deliver to ${user.city}.`;
    throw new AppError(422, 'OUT_OF_CITY', message);
  }
  if (!restaurant.isOpen) {
    const message = `${restaurant.name} is closed and is not taking orders. Choose another restaurant.`;
    throw new AppError(422, 'RESTAURANT_CLOSED', message);
  }
}

/** Dishes cook in parallel, so the slowest one decides. Null if there is nothing to deliver. */
export function cartEta(
  user: User,
  { restaurant, lines }: LoadedCart,
  address?: Point,
): number | null {
  const travel = restaurant ? travelTo(user, restaurant, address) : null;
  if (travel === null || lines.length === 0) return null;
  return travel + Math.max(...lines.map(({ dish }) => dish.prepMinutes));
}

/** Above this total, place_order needs a second yes. A budget alone never blocks an order. */
export function isHighValue(total: number): boolean {
  return total > HIGH_VALUE_LIMIT;
}

/** What the user should hear about the total before they say yes. */
function totalWarnings(user: User, total: number): string[] {
  const warnings: string[] = [];
  if (isHighValue(total)) {
    warnings.push(`The total ₹${total} is above ₹${HIGH_VALUE_LIMIT}, so it needs a second yes.`);
  }
  if (user.defaultBudget !== null && total > user.defaultBudget) {
    warnings.push(
      `The total ₹${total} is above the user's budget of ₹${user.defaultBudget}. Tell the user before asking for a yes.`,
    );
  }
  return warnings;
}

export function cartView(user: User, loaded: LoadedCart) {
  const { cart, restaurant, lines, guard } = loaded;
  const items = lines.map(({ dish, quantity }) => ({
    dish_id: dish.id,
    name: dish.name,
    price: dish.price,
    quantity,
    line_total: dish.price * quantity,
    blocked_reasons: blocksFor(guard, dish).map((block) => block.reason),
  }));
  const price = priceBreakdown(items.reduce((sum, item) => sum + item.line_total, 0));
  const place = restaurant ? restaurantView(restaurant, user, new Date()) : null;

  const warnings = [
    ...items
      .filter((item) => item.blocked_reasons.length > 0)
      .map((item) => `Remove ${item.name}: ${item.blocked_reasons.join(', ')}.`),
    ...totalWarnings(user, price.total),
    ...untrackedWarnings(guard.untracked),
  ];
  if (place && !place.can_order) warnings.push(`${place.name} cannot take this order.`);
  else if (place?.may_be_closed_now) {
    warnings.push(`${place.name} may be closed now. Its hours are ${place.open_hours}.`);
  }
  return {
    id: cart?.id ?? null,
    restaurant: place,
    items,
    ...price,
    budget_exceeded: user.defaultBudget !== null && price.total > user.defaultBudget,
    eta_minutes: cartEta(user, loaded),
    allergens_checked: guard.allergens,
    warnings,
  };
}

export async function viewCart(db: Database, user: User) {
  return cartView(user, await loadCart(db, user));
}

export async function addToCart(db: Database, user: User, input: AddItemInput) {
  // Saved first and separately: the allergy stays known even if this dish is refused.
  await rememberAllergens(db, user, input.extra_allergens);
  if (input.mode === 'set' && input.quantity === 0) return setQuantity(db, user, input.dish_id, 0);

  const found = await findDish(db, input.dish_id);
  if (!found) throw notFound('Dish');
  const { dish, restaurant } = found;

  return db.transaction(async (tx) => {
    const cart = await lockCart(tx, user.id);
    checkRestaurant(user, restaurant);
    const blocks = blocksFor(guardFor(user, cart), dish);
    if (blocks.length > 0) throw blockedError(dish.name, blocks);

    if (cart.restaurantId !== null && cart.restaurantId !== restaurant.id) {
      if (!input.replace_cart) {
        const other = await findRestaurant(tx, cart.restaurantId);
        const message = `The cart has dishes from ${other?.name}. An order can only come from one restaurant. Ask the user, then send replace_cart: true to empty the cart and add ${dish.name} from ${restaurant.name}.`;
        throw new AppError(409, 'DIFFERENT_RESTAURANT', message);
      }
      await emptyCart(tx, cart.id);
    }

    const lines = await listLines(tx, cart.id);
    const current = lines.find((line) => line.dish.id === dish.id)?.quantity ?? 0;
    const quantity = input.mode === 'set' ? input.quantity : current + input.quantity;
    if (quantity > MAX_QUANTITY) {
      const message = `At most ${MAX_QUANTITY} of one dish. This would make ${quantity} of ${dish.name}.`;
      throw new AppError(422, 'QUANTITY_LIMIT', message);
    }
    await saveLine(tx, cart.id, dish.id, quantity);
    await setRestaurant(tx, cart.id, restaurant.id);
    return viewCart(tx, user);
  });
}

/** Sets the exact quantity of a dish that is already in the cart. Zero removes it. */
export async function setQuantity(db: Database, user: User, dishId: string, quantity: number) {
  return db.transaction(async (tx) => {
    const cart = await lockCart(tx, user.id);
    const lines = await listLines(tx, cart.id);
    const line = lines.find(({ dish }) => dish.id === dishId);
    if (!line) throw notInCart();

    if (quantity > 0) {
      const blocks = blocksFor(guardFor(user, cart), line.dish);
      if (blocks.length > 0) throw blockedError(line.dish.name, blocks);
      await saveLine(tx, cart.id, dishId, quantity);
    } else if (lines.length === 1) {
      await emptyCart(tx, cart.id);
    } else {
      await deleteLine(tx, cart.id, dishId);
    }
    return viewCart(tx, user);
  });
}

/** Remembers allergens from a chat message. Every later search, cart and order checks them. */
export async function rememberFromChat(db: Database, user: User, text: string) {
  await rememberAllergens(db, user, findMentionedAllergens(text));
  return viewCart(db, user);
}

/** Only for the user's own click. There is no tool for it, so a model can never do this. */
export async function forgetChatAllergens(db: Database, user: User) {
  return db.transaction(async (tx) => {
    const cart = await lockCart(tx, user.id);
    await saveAllergens(tx, cart.id, { tracked: [], untracked: [] });
    return viewCart(tx, user);
  });
}

export async function clearCart(db: Database, user: User) {
  return db.transaction(async (tx) => {
    const cart = await lockCart(tx, user.id);
    await emptyCart(tx, cart.id);
    return viewCart(tx, user);
  });
}
