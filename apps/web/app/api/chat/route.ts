import { createUIMessageStreamResponse } from 'ai';
import { callApi } from '@/lib/api';
import { readMessages } from '@/lib/chat-request';
import { readConfig } from '@/lib/config';
import { askGenie } from '@/lib/genie';
import { geminiModels, withRetry } from '@/lib/model';
import { errorResponse, readBody, requireToken } from '@/lib/respond';

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const token = requireToken();
    const messages = await readMessages(await readBody(request));
    const { API_URL, GOOGLE_GENERATIVE_AI_API_KEY, LLM_MODEL } = readConfig();
    // Refuses when the user has no messages left today, before any model quota is spent.
    await callApi(API_URL, '/chat/messages', { method: 'POST', token });
    const model = withRetry(geminiModels(GOOGLE_GENERATIVE_AI_API_KEY, LLM_MODEL), {
      maxWaitMs: 20_000,
      silenceMs: 6_000,
      // Well inside maxDuration, so a stalled model still leaves time for our own reply.
      deadlineMs: 35_000,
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
