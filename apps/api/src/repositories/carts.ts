import { and, eq, getTableColumns, sql } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { cartItems, carts, dishes } from '../db/schema.js';
import type { ParsedAllergens } from '../domain/allergens.js';
import type { Dish } from './catalog.js';

export type Cart = typeof carts.$inferSelect;
export interface CartLine {
  dish: Dish;
  quantity: number;
}

export async function findCart(db: Database, userId: string): Promise<Cart | undefined> {
  const [cart] = await db.select().from(carts).where(eq(carts.userId, userId));
  return cart;
}

/**
 * Returns the user's cart, creating it if needed, and holds it until the transaction
 * ends. Requests that change the same cart at the same moment then run one by one.
 */
export async function lockCart(tx: Database, userId: string): Promise<Cart> {
  await tx.insert(carts).values({ userId }).onConflictDoNothing({ target: carts.userId });
  const [cart] = await tx.select().from(carts).where(eq(carts.userId, userId)).for('update');
  if (!cart) throw new Error('Cart disappeared while it was being locked');
  return cart;
}

export async function listLines(db: Database, cartId: string): Promise<CartLine[]> {
  return db
    .select({ dish: getTableColumns(dishes), quantity: cartItems.quantity })
    .from(cartItems)
    .innerJoin(dishes, eq(dishes.id, cartItems.dishId))
    .where(eq(cartItems.cartId, cartId))
    .orderBy(dishes.id);
}

export async function saveLine(
  tx: Database,
  cartId: string,
  dishId: string,
  quantity: number,
): Promise<void> {
  await tx
    .insert(cartItems)
    .values({ cartId, dishId, quantity })
    .onConflictDoUpdate({
      target: [cartItems.cartId, cartItems.dishId],
      set: { quantity: sql`excluded.qty` },
    });
}

export async function deleteLine(tx: Database, cartId: string, dishId: string): Promise<void> {
  await tx.delete(cartItems).where(and(eq(cartItems.cartId, cartId), eq(cartItems.dishId, dishId)));
}

export async function setRestaurant(
  tx: Database,
  cartId: string,
  restaurantId: string | null,
): Promise<void> {
  await tx.update(carts).set({ restaurantId }).where(eq(carts.id, cartId));
}

/** Removes the dishes but keeps the allergens mentioned in chat. */
export async function emptyCart(tx: Database, cartId: string): Promise<void> {
  await tx.delete(cartItems).where(eq(cartItems.cartId, cartId));
  await setRestaurant(tx, cartId, null);
}

export async function saveAllergens(
  tx: Database,
  cartId: string,
  allergens: ParsedAllergens,
): Promise<void> {
  await tx
    .update(carts)
    .set({ extraAllergens: allergens.tracked, untrackedAllergens: allergens.untracked })
    .where(eq(carts.id, cartId));
}
