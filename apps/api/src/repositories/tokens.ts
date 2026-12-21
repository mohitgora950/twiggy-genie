import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { apiTokens, users } from '../db/schema.js';
import type { User } from './users.js';

type TokenKind = (typeof apiTokens.$inferInsert)['kind'];

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** The returned token cannot be read back later; only its hash is stored. */
export async function createToken(
  db: Database,
  userId: string,
  kind: TokenKind,
  lifetimeMs: number,
): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await db.insert(apiTokens).values({
    userId,
    kind,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + lifetimeMs),
  });
  return token;
}

export async function findUserByToken(db: Database, token: string): Promise<User | undefined> {
  const [row] = await db
    .select({ user: users })
    .from(apiTokens)
    .innerJoin(users, eq(users.id, apiTokens.userId))
    .where(and(eq(apiTokens.tokenHash, hashToken(token)), gt(apiTokens.expiresAt, new Date())));
  return row?.user;
}

export async function deleteToken(db: Database, token: string): Promise<void> {
  await db.delete(apiTokens).where(eq(apiTokens.tokenHash, hashToken(token)));
}
