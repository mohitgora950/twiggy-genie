import { and, eq, isNull } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { confirmations } from '../db/schema.js';

export type Confirmation = typeof confirmations.$inferSelect;

export async function insertConfirmation(
  db: Database,
  values: typeof confirmations.$inferInsert,
): Promise<string> {
  const [row] = await db.insert(confirmations).values(values).returning({ id: confirmations.id });
  if (!row) throw new Error('Confirmation was not created');
  return row.id;
}

export async function findConfirmation(
  db: Database,
  userId: string,
  id: string,
): Promise<Confirmation | undefined> {
  const [row] = await db
    .select()
    .from(confirmations)
    .where(and(eq(confirmations.id, id), eq(confirmations.userId, userId)));
  return row;
}

/** Only one caller can ever get `true` for the same id. */
export async function consumeConfirmation(
  tx: Database,
  userId: string,
  id: string,
): Promise<boolean> {
  const rows = await tx
    .update(confirmations)
    .set({ usedAt: new Date() })
    .where(
      and(eq(confirmations.id, id), eq(confirmations.userId, userId), isNull(confirmations.usedAt)),
    )
    .returning({ id: confirmations.id });
  return rows.length === 1;
}
