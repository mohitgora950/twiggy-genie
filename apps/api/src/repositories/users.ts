import { eq } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { users } from '../db/schema.js';

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

/** Returns undefined if the email is already used. */
export async function insertUser(db: Database, values: NewUser): Promise<User | undefined> {
  const [user] = await db
    .insert(users)
    .values(values)
    .onConflictDoNothing({ target: users.email })
    .returning();
  return user;
}

export async function findUserByEmail(db: Database, email: string): Promise<User | undefined> {
  const [user] = await db.select().from(users).where(eq(users.email, email));
  return user;
}

export async function updateUser(
  db: Database,
  userId: string,
  values: Partial<NewUser>,
): Promise<User | undefined> {
  const [user] = await db.update(users).set(values).where(eq(users.id, userId)).returning();
  return user;
}
