import { and, eq } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { orders } from '../db/schema.js';

export async function findOrder(db: Database, userId: string, orderId: string) {
  const [order] = await db
    .select({
      id: orders.id,
      restaurant_id: orders.restaurantId,
      items: orders.items,
      food_total: orders.foodTotal,
      delivery_fee: orders.deliveryFee,
      tax: orders.tax,
      total: orders.total,
      address: orders.address,
      status: orders.status,
      eta_minutes: orders.etaMinutes,
      placed_at: orders.placedAt,
    })
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)));
  return order;
}
