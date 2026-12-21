import type { Database } from '../db/client.js';
import { indiaDate } from '../domain/delivery.js';
import { AppError } from '../errors.js';
import { addChatMessage } from '../repositories/chat-usage.js';
import type { User } from '../repositories/users.js';

/** Counts one chat message, or refuses it when the user has no messages left today. */
export async function countChatMessage(
  db: Database,
  user: User,
  limit: number,
  now = new Date(),
): Promise<void> {
  if (await addChatMessage(db, user.id, indiaDate(now), limit)) return;
  throw new AppError(
    429,
    'CHAT_LIMIT_REACHED',
    `You have used all ${limit} chat messages for today. Your cart is saved, and you can chat again after midnight, Indian time.`,
  );
}
