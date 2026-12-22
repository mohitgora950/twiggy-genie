import { and, count, eq, inArray, isNull, like, lt } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { orders, users } from '../db/schema.js';

/** Only users made by POST /api/eval/token look like this. They have no password. */
export const TEST_USER_EMAIL = 'eval+%@twiggy.test';

export interface TestUser {
  id: string;
  email: string;
  createdAt: Date;
  orders: number;
}

/**
 * Lists the users made for tests and guest chats before a time. Their carts, orders and tokens
 * go with them when they are deleted. Users who can log in, like the demo user, are never listed.
 */
export async function findTestUsers(db: Database, before: Date): Promise<TestUser[]> {
  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      createdAt: users.createdAt,
      orders: count(orders.id),
    })
    .from(users)
    .leftJoin(orders, eq(orders.userId, users.id))
    .where(
      and(
        like(users.email, TEST_USER_EMAIL),
        isNull(users.passwordHash),
        lt(users.createdAt, before),
      ),
    )
    .groupBy(users.id)
    .orderBy(users.createdAt);
  return rows;
}

/** Deletes exactly these users, if they are still test users. Returns how many went. */
export async function deleteTestUsers(db: Database, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const deleted = await db
    .delete(users)
    .where(
      and(inArray(users.id, ids), like(users.email, TEST_USER_EMAIL), isNull(users.passwordHash)),
    )
    .returning({ id: users.id });
  return deleted.length;
}
