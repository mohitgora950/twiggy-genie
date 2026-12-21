import { createUIMessageStreamResponse, safeValidateUIMessages } from 'ai';
import { z } from 'zod';
import { ApiError } from '@/lib/api';
import { readConfig } from '@/lib/config';
import { askGenie } from '@/lib/genie';
import { geminiModels, withRetry } from '@/lib/model';
import { errorResponse, readBody, requireToken } from '@/lib/respond';
import { messageText, type GenieMessage } from '@/lib/types';

export const maxDuration = 60;

const MAX_TEXT = 2000;
/** More than Genie reads, so one huge request cannot keep the server busy. */
const MAX_MESSAGES = 40;

const bodySchema = z.object({ messages: z.array(z.unknown()).min(1) });

async function readMessages(request: Request): Promise<GenieMessage[]> {
  const invalid = new ApiError(400, 'INVALID_INPUT', 'Send a list of chat messages.');
  const body = bodySchema.safeParse(await readBody(request));
  if (!body.success) throw invalid;
  const result = await safeValidateUIMessages<GenieMessage>({
    messages: body.data.messages.slice(-MAX_MESSAGES),
  });
  if (!result.success) throw invalid;

  const messages = result.data.filter(({ role }) => role === 'user' || role === 'assistant');
  const latest = messages.at(-1);
  if (latest?.role !== 'user' || messageText(latest) === '') {
    throw new ApiError(400, 'INVALID_INPUT', 'Write a message first.');
  }
  if (messageText(latest).length > MAX_TEXT) {
    throw new ApiError(400, 'INVALID_INPUT', `Keep a message under ${MAX_TEXT} characters.`);
  }
  return messages;
}

export async function POST(request: Request) {
  try {
    const token = requireToken();
    const messages = await readMessages(request);
    const { API_URL, GOOGLE_GENERATIVE_AI_API_KEY, LLM_MODEL } = readConfig();
    const model = withRetry(geminiModels(GOOGLE_GENERATIVE_AI_API_KEY, LLM_MODEL), {
      maxWaitMs: 20_000,
      silenceMs: 6_000,
      onFailure: (name, reason) => console.warn(`${name}: ${reason}`),
    });
    const stream = await askGenie({
      apiUrl: API_URL,
      token,
      model,
      messages,
      signal: request.signal,
    });
    return createUIMessageStreamResponse({ stream });
  } catch (error) {
    return errorResponse(error);
  }
}
