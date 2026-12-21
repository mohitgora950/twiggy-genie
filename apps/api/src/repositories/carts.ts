import { and, asc, eq } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { cartItems, carts, dishes } from '../db/schema.js';

export async function findCart(db: Database, userId: string, cartId: string) {
  const [cart] = await db
    .select()
    .from(carts)
    .where(and(eq(carts.id, cartId), eq(carts.userId, userId)));
  if (!cart) return undefined;

  const items = await db
    .select({ dish_id: dishes.id, name: dishes.name, price: dishes.price, qty: cartItems.qty })
    .from(cartItems)
    .innerJoin(dishes, eq(dishes.id, cartItems.dishId))
    .where(eq(cartItems.cartId, cart.id))
    .orderBy(asc(dishes.id));
  return {
    id: cart.id,
    restaurant_id: cart.restaurantId,
    extra_allergens: cart.extraAllergens,
    items,
  };
}
