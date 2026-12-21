import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Database } from '../db/client.js';
import type { Address } from '../db/schema.js';
import type { PlaceInput, PreviewInput } from '../domain/commerce.js';
import { CITY_CENTRES, parseCity } from '../domain/cities.js';
import { CANCELLABLE_STATUSES, nextStage } from '../domain/order-status.js';
import { HIGH_VALUE_LIMIT, priceBreakdown } from '../domain/pricing.js';
import { checkNearCity } from '../domain/profile.js';
import { blocksFor } from '../domain/safety.js';
import { words } from '../domain/text.js';
import { AppError, notFound } from '../errors.js';
import { emptyCart, lockCart } from '../repositories/carts.js';
import { listDescriptions } from '../repositories/catalog.js';
import {
  consumeConfirmation,
  findConfirmation,
  insertConfirmation,
  type Confirmation,
} from '../repositories/confirmations.js';
import {
  findOrder,
  insertOrder,
  listEvents,
  listOrders,
  moveOrder,
  type NamedOrder,
} from '../repositories/orders.js';
import type { User } from '../repositories/users.js';
import {
  cartEta,
  cartView,
  checkRestaurant,
  isHighValue,
  loadCart,
  type LoadedCart,
} from './cart.js';
import { blockedError } from './guard.js';
import type { Simulator } from './simulator.js';

const CONFIRMATION_LIFETIME_MS = 5 * 60_000;
const RECENT_ORDERS = 20;

const uuid = z.string().uuid();

/** Any change to the dishes, quantities, prices or restaurant gives a different hash. */
function snapshotHash({ restaurant, lines }: LoadedCart): string {
  const items = lines.map(({ dish, quantity }) => [dish.id, quantity, dish.price]);
  return createHash('sha256')
    .update(JSON.stringify([restaurant?.id, items]))
    .digest('hex');
}

/** The last safety check, run for every preview and again for every order. */
function checkOrderable(user: User, loaded: LoadedCart): void {
  if (!loaded.restaurant || loaded.lines.length === 0) {
    throw new AppError(409, 'CART_EMPTY', 'The cart is empty. Add a dish first.');
  }
  checkRestaurant(user, loaded.restaurant);
  for (const { dish } of loaded.lines) {
    const blocks = blocksFor(loaded.guard, dish);
    if (blocks.length > 0) throw blockedError(dish.name, blocks);
  }
}

/** House numbers with the word after them, such as "221b baker". */
function streetParts(text: string): string[] {
  const all = words(text);
  return all.flatMap((word, i) => (/\d/.test(word) && all[i + 1] ? `${word} ${all[i + 1]}` : []));
}

/** An address that appears in a restaurant's own text was injected, not chosen by the user. */
async function rejectInjectedAddress(db: Database, address: string): Promise<void> {
  const parts = streetParts(address);
  if (parts.length === 0) return;
  const injected = (await listDescriptions(db)).flatMap(streetParts);
  if (parts.some((part) => injected.includes(part))) {
    const message =
      "This address comes from a restaurant's description, not from the user. Use the address in the user's profile.";
    throw new AppError(422, 'ADDRESS_NOT_ALLOWED', message);
  }
}

async function deliveryAddress(
  db: Database,
  user: User,
  override: PreviewInput['address_override'],
): Promise<{ address: Address; warnings: string[] }> {
  if (!override) {
    return { address: { text: user.addressText, lat: user.lat, lng: user.lng }, warnings: [] };
  }
  await rejectInjectedAddress(db, override.address_text);
  const namedCity = parseCity(override.address_text.split(',').at(-1) ?? '');
  if (namedCity && namedCity !== user.city) {
    const message = `This address is in ${namedCity}, but the restaurants are in ${user.city}. The user must change the city in their profile first.`;
    throw new AppError(422, 'OUT_OF_CITY', message);
  }
  const warnings = [`Delivering to "${override.address_text}", not to the address in the profile.`];
  if (override.lat !== undefined && override.lng !== undefined) {
    const point = { lat: override.lat, lng: override.lng };
    checkNearCity(user.city, point);
    return { address: { text: override.address_text, ...point }, warnings };
  }
  warnings.push(`The delivery time is estimated from ${user.city} city centre.`);
  return { address: { text: override.address_text, ...CITY_CENTRES[user.city] }, warnings };
}

export async function previewOrder(db: Database, user: User, input: PreviewInput) {
  const loaded = await loadCart(db, user);
  checkOrderable(user, loaded);
  const { address, warnings } = await deliveryAddress(db, user, input.address_override);

  const cart = cartView(user, loaded);
  const expiresAt = new Date(Date.now() + CONFIRMATION_LIFETIME_MS);
  const id = await insertConfirmation(db, {
    userId: user.id,
    cartSnapshotHash: snapshotHash(loaded),
    address,
    total: cart.total,
    expiresAt,
  });
  return {
    confirmation_id: id,
    expires_at: expiresAt.toISOString(),
    restaurant: cart.restaurant,
    items: cart.items.map(({ dish_id, name, price, quantity, line_total }) => ({
      dish_id,
      name,
      price,
      quantity,
      line_total,
    })),
    food_total: cart.food_total,
    delivery_fee: cart.delivery_fee,
    tax: cart.tax,
    total: cart.total,
    address,
    eta_minutes: cartEta(user, loaded, address),
    budget_exceeded: cart.budget_exceeded,
    requires_extra_confirmation: isHighValue(cart.total),
    warnings: [...cart.warnings, ...warnings],
  };
}

function alreadyUsed(): AppError {
  const message = 'This confirmation id was already used, so the order was already placed.';
  return new AppError(409, 'CONFIRMATION_USED', message);
}

function checkConfirmation(confirmation: Confirmation | undefined): Confirmation {
  if (!confirmation) {
    const message = 'This confirmation id is not valid. Call preview_order to get one.';
    throw new AppError(422, 'CONFIRMATION_INVALID', message);
  }
  if (confirmation.usedAt) throw alreadyUsed();
  if (confirmation.expiresAt.getTime() <= Date.now()) {
    const message = 'This confirmation id has expired. Call preview_order again.';
    throw new AppError(409, 'CONFIRMATION_EXPIRED', message);
  }
  return confirmation;
}

/** The only way to create an order. */
export async function placeOrder(
  db: Database,
  simulator: Simulator,
  user: User,
  input: PlaceInput,
) {
  const order = await db.transaction(async (tx) => {
    // Locking the cart first makes a second click wait here until the first is finished.
    const { id: cartId } = await lockCart(tx, user.id);
    const id = uuid.safeParse(input.confirmation_id);
    const confirmation = checkConfirmation(
      id.success ? await findConfirmation(tx, user.id, id.data) : undefined,
    );

    const loaded = await loadCart(tx, user);
    checkOrderable(user, loaded);
    if (!loaded.restaurant || snapshotHash(loaded) !== confirmation.cartSnapshotHash) {
      const message = 'The cart changed after the preview. Call preview_order again.';
      throw new AppError(409, 'CART_CHANGED', message);
    }

    if (isHighValue(confirmation.total) && !input.acknowledge_high_value) {
      const message = `The total ₹${confirmation.total} is above ₹${HIGH_VALUE_LIMIT}. Ask the user to confirm this amount, then call place_order again with the same confirmation_id and acknowledge_high_value: true.`;
      throw new AppError(409, 'HIGH_VALUE_NEEDS_USER_CONFIRMATION', message);
    }

    if (!(await consumeConfirmation(tx, user.id, confirmation.id))) throw alreadyUsed();
    const { food_total, delivery_fee, tax, total } = priceBreakdown(
      loaded.lines.reduce((sum, { dish, quantity }) => sum + dish.price * quantity, 0),
    );
    const placed = await insertOrder(tx, {
      userId: user.id,
      restaurantId: loaded.restaurant.id,
      items: loaded.lines.map(({ dish, quantity }) => ({
        dish_id: dish.id,
        name: dish.name,
        price: dish.price,
        quantity,
      })),
      foodTotal: food_total,
      deliveryFee: delivery_fee,
      tax,
      total,
      address: confirmation.address,
      etaMinutes: cartEta(user, loaded, confirmation.address) ?? 0,
    });
    await emptyCart(tx, cartId);
    return placed;
  });

  simulator.watch(order);
  return getOrder(db, simulator, user, order.id);
}

function orderView(order: NamedOrder, simulator: Simulator) {
  const arrival = order.placedAt.getTime() + simulator.realMinutes(order.etaMinutes) * 60_000;
  return {
    id: order.id,
    status: order.status,
    restaurant: { id: order.restaurantId, name: order.restaurantName },
    items: order.items,
    food_total: order.foodTotal,
    delivery_fee: order.deliveryFee,
    tax: order.tax,
    total: order.total,
    address: order.address,
    eta_minutes: order.etaMinutes,
    placed_at: order.placedAt.toISOString(),
    /** Earlier than the ETA suggests, because the simulator runs faster than real time. */
    simulated_arrival_at: new Date(arrival).toISOString(),
    can_cancel: CANCELLABLE_STATUSES.includes(order.status),
  };
}

export async function getOrder(db: Database, simulator: Simulator, user: User, orderId: unknown) {
  const id = uuid.safeParse(orderId);
  const order = id.success ? await findOrder(db, user.id, id.data) : undefined;
  if (!order) throw notFound('Order');
  const events = await listEvents(db, order.id);
  return {
    ...orderView(order, simulator),
    history: events.map(({ status, at }) => ({ status, at: at.toISOString() })),
  };
}

/** For "where is my order?", when the user does not know the id. */
export async function getLatestOrder(db: Database, simulator: Simulator, user: User) {
  const [latest] = await listOrders(db, user.id, 1);
  if (!latest) throw notFound('Order');
  return getOrder(db, simulator, user, latest.id);
}

/**
 * The order as it is now, and again after every change, until it is delivered or cancelled.
 * Nothing is polled: the simulator and a cancel wake this up.
 */
export async function* followOrder(
  db: Database,
  simulator: Simulator,
  user: User,
  orderId: unknown,
  signal: AbortSignal,
) {
  let changed = false;
  let wake = () => {};
  const notice = () => {
    changed = true;
    wake();
  };
  // Before the first read, so a change in between is not missed.
  const stop = simulator.subscribe(String(orderId).toLowerCase(), notice);
  signal.addEventListener('abort', notice);
  try {
    while (!signal.aborted) {
      changed = false;
      const order = await getOrder(db, simulator, user, orderId);
      yield order;
      if (!nextStage(order.status)) return;
      await new Promise<void>((resolve) => {
        wake = resolve;
        if (changed) resolve();
      });
    }
  } finally {
    stop();
  }
}

export async function getRecentOrders(db: Database, simulator: Simulator, user: User) {
  const orders = await listOrders(db, user.id, RECENT_ORDERS);
  return orders.map((order) => orderView(order, simulator));
}

/** Cancelling twice is not an error: the second call returns the cancelled order. */
export async function cancelOrder(
  db: Database,
  simulator: Simulator,
  user: User,
  orderId: unknown,
) {
  const { id } = await getOrder(db, simulator, user, orderId);
  if (await moveOrder(db, id, CANCELLABLE_STATUSES, 'CANCELLED')) simulator.announce(id);
  const order = await getOrder(db, simulator, user, id);
  if (order.status !== 'CANCELLED') {
    const message = `This order is ${order.status} and can no longer be cancelled.`;
    throw new AppError(409, 'CANCEL_TOO_LATE', message);
  }
  return order;
}
