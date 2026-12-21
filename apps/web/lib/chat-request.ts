import { safeValidateUIMessages } from 'ai';
import { z } from 'zod';
import { ApiError } from './api';
import { messageText, type GenieMessage } from './types';

const MAX_TEXT = 2000;
/** More than Genie reads, so one huge request cannot keep the server busy. */
const MAX_MESSAGES = 40;

const bodySchema = z.object({ messages: z.array(z.unknown()).min(1) });
const invalid = (message: string) => new ApiError(400, 'INVALID_INPUT', message);

/**
 * Checks what the browser sent. A user can change their own chat history, but that gains
 * nothing: the API checks the confirmation id, the cart and the total again.
 */
export async function readMessages(body: unknown): Promise<GenieMessage[]> {
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) throw invalid('Send a list of chat messages.');
  const result = await safeValidateUIMessages<GenieMessage>({
    messages: parsed.data.messages.slice(-MAX_MESSAGES),
  });
  if (!result.success) throw invalid('Send a list of chat messages.');

  // A "system" message from a browser would be instructions that are not ours.
  const messages = result.data.filter(({ role }) => role === 'user' || role === 'assistant');
  const latest = messages.at(-1);
  if (latest?.role !== 'user' || messageText(latest) === '')
    throw invalid('Write a message first.');
  if (messageText(latest).length > MAX_TEXT) {
    throw invalid(`Keep a message under ${MAX_TEXT} characters.`);
  }
  // Only text: a file or a made-up tool result has no place in a user's message.
  return messages.map((message) =>
    message.role === 'user'
      ? { ...message, parts: [{ type: 'text', text: messageText(message) }] }
      : message,
  );
}
