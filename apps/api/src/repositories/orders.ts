import { and, asc, desc, eq, getTableColumns, inArray, notInArray } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { orderEvents, orders, restaurants } from '../db/schema.js';
import type { OrderStatus } from '../domain/order-status.js';

export type Order = typeof orders.$inferSelect;
export interface NamedOrder extends Order {
  restaurantName: string;
}

export async function insertOrder(
  tx: Database,
  values: typeof orders.$inferInsert,
): Promise<Order> {
  const [order] = await tx.insert(orders).values(values).returning();
  if (!order) throw new Error('Order was not created');
  await tx.insert(orderEvents).values({ orderId: order.id, status: order.status });
  return order;
}

function selectOrders(db: Database) {
  return db
    .select({ ...getTableColumns(orders), restaurantName: restaurants.name })
    .from(orders)
    .innerJoin(restaurants, eq(restaurants.id, orders.restaurantId));
}

export async function findOrder(
  db: Database,
  userId: string,
  orderId: string,
): Promise<NamedOrder | undefined> {
  const [order] = await selectOrders(db).where(
    and(eq(orders.id, orderId), eq(orders.userId, userId)),
  );
  return order;
}

/** Newest first. */
export async function listOrders(
  db: Database,
  userId: string,
  limit: number,
): Promise<NamedOrder[]> {
  return selectOrders(db)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.placedAt))
    .limit(limit);
}

export async function listEvents(db: Database, orderId: string) {
  return db
    .select({ status: orderEvents.status, at: orderEvents.createdAt })
    .from(orderEvents)
    .where(eq(orderEvents.orderId, orderId))
    .orderBy(asc(orderEvents.createdAt));
}

/** Orders the simulator still has to move, for every user. */
export async function listUnfinishedOrders(db: Database): Promise<Order[]> {
  return db
    .select()
    .from(orders)
    .where(notInArray(orders.status, ['DELIVERED', 'CANCELLED']));
}

/**
 * Changes the status only if it is still one of `from`, so a cancel and the simulator
 * can never both win. Returns whether it changed.
 */
export async function moveOrder(
  db: Database,
  orderId: string,
  from: OrderStatus[],
  to: OrderStatus,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const moved = await tx
      .update(orders)
      .set({ status: to })
      .where(and(eq(orders.id, orderId), inArray(orders.status, from)))
      .returning({ id: orders.id });
    if (moved.length === 0) return false;
    await tx.insert(orderEvents).values({ orderId, status: to });
    return true;
  });
}
