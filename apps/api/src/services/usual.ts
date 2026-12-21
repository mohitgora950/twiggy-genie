import type { Database } from '../db/client.js';
import { blocksFor } from '../domain/safety.js';
import { findDish } from '../repositories/catalog.js';
import { listOrders, type NamedOrder } from '../repositories/orders.js';
import type { User } from '../repositories/users.js';
import { loadCart } from './cart.js';

/** Enough to see a habit, and old tastes are forgotten. */
const ORDERS_TO_READ = 20;

/** The same dishes from the same restaurant, however many of each. */
function mealKey({ restaurantId, items }: NamedOrder): string {
  return [restaurantId, ...items.map((item) => item.dish_id).sort()].join(' ');
}

/**
 * What the user orders most often: the same dishes from the same restaurant. The newest meal
 * wins a tie, and its quantities count. A meal that cannot be ordered now, or that is no longer
 * safe for the user, is skipped. Null when there is nothing to suggest.
 */
export async function getUsual(db: Database, user: User) {
  const meals = new Map<string, { latest: NamedOrder; times: number }>();
  const all = await listOrders(db, user.id, ORDERS_TO_READ);
  const orders = all.filter(({ status }) => status !== 'CANCELLED');
  for (const order of orders) {
    const key = mealKey(order);
    const meal = meals.get(key);
    // Newest first, so the first one seen is the latest.
    if (meal) meal.times++;
    else meals.set(key, { latest: order, times: 1 });
  }
  if (meals.size === 0) return null;

  const { guard } = await loadCart(db, user);
  for (const { latest, times } of [...meals.values()].sort((a, b) => b.times - a.times)) {
    const found = await Promise.all(latest.items.map((item) => findDish(db, item.dish_id)));
    const items = found.flatMap((entry, i) => {
      const ok =
        entry?.restaurant.isOpen &&
        entry.restaurant.city === user.city &&
        blocksFor(guard, entry.dish).length === 0;
      if (!ok) return [];
      const { id, name, price } = entry.dish;
      return [{ dish_id: id, name, price, quantity: latest.items[i]?.quantity ?? 1 }];
    });
    if (items.length === latest.items.length) {
      const restaurant = { id: latest.restaurantId, name: latest.restaurantName };
      // "Same as last time" is only this meal if it really was the last one.
      return { restaurant, items, times_ordered: times, was_last_order: latest === orders[0] };
    }
  }
  return null;
}
