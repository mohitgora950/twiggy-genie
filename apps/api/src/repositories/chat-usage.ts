import { lt, sql } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { chatUsage } from '../db/schema.js';

/** Counts one message, unless the user already has `limit` on this day. Safe for parallel calls. */
export async function addChatMessage(
  db: Database,
  userId: string,
  day: string,
  limit: number,
): Promise<boolean> {
  const rows = await db
    .insert(chatUsage)
    .values({ userId, day, messages: 1 })
    .onConflictDoUpdate({
      target: [chatUsage.userId, chatUsage.day],
      set: { messages: sql`${chatUsage.messages} + 1` },
      setWhere: lt(chatUsage.messages, limit),
    })
    .returning({ messages: chatUsage.messages });
  return rows.length === 1;
}
