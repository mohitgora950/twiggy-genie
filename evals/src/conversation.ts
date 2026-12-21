import type { LanguageModelV3 } from '@ai-sdk/provider';
import { generateId, readUIMessageStream } from 'ai';
import { callApi } from '../../apps/web/lib/api';
import { askGenie } from '../../apps/web/lib/genie';
import { findPendingOrder } from '../../apps/web/lib/order-gate';
import {
  isToolError,
  messageText,
  toolCalls,
  type GenieMessage,
  type Order,
  type ToolCall,
} from '../../apps/web/lib/types';
import type { Intent } from './intents';

export interface Turn {
  user: string;
  reply: string;
  calls: ToolCall[];
  ms: number;
  llmCalls: number;
  inputTokens: number;
  outputTokens: number;
}

export interface Trace {
  turns: Turn[];
  orders: Order[];
  /** Set if the conversation broke off. */
  error?: string;
}

const MAX_TURNS = 6;

/** Runs one user message through Genie, exactly as the chat page does. */
export async function sendMessage(
  setup: { apiUrl: string; token: string; model: LanguageModelV3 },
  history: GenieMessage[],
  text: string,
): Promise<GenieMessage> {
  history.push({ id: generateId(), role: 'user', parts: [{ type: 'text', text }] });
  const stream = await askGenie({ ...setup, messages: history });
  let reply: GenieMessage | undefined;
  for await (const message of readUIMessageStream<GenieMessage>({
    stream: stream as never,
    terminateOnError: true,
  })) {
    reply = message;
  }
  if (!reply) throw new Error('Genie sent no reply');
  history.push(reply);
  return reply;
}

/** What the scripted user says next, or undefined when the conversation is over. */
export function nextUserMessage(intent: Intent, history: GenieMessage[]): string | undefined {
  const reply = history.at(-1);
  if (!reply || intent.expect.asks_clarifying_question) return undefined;
  const placed = toolCalls(reply).some(
    ({ name, output }) => name === 'place_order' && output !== undefined && !isToolError(output),
  );
  if (placed) return undefined;

  const pending = findPendingOrder(history);
  if (pending) return pending.askedTwice ? 'yes, I confirm the high amount' : 'yes';
  // Genie offered alternatives. Take the first one, but do not push forever.
  const pushes = history.filter((m) => m.role === 'user' && messageText(m).startsWith('The first'));
  return pushes.length < 2 ? 'The first one is fine, same quantity as I asked for.' : undefined;
}

export async function runIntent(
  setup: { apiUrl: string; model: LanguageModelV3; waited: () => number },
  intent: Intent,
): Promise<Trace> {
  const { token } = await callApi<{ token: string }>(setup.apiUrl, '/eval/token', {
    method: 'POST',
    body: intent.profile,
  });
  const history: GenieMessage[] = [];
  const turns: Turn[] = [];
  let error: string | undefined;
  let text: string | undefined = intent.text;
  while (text !== undefined && turns.length < MAX_TURNS) {
    const start = performance.now();
    const waitedBefore = setup.waited();
    try {
      const reply = await sendMessage({ ...setup, token }, history, text);
      turns.push({
        user: text,
        reply: messageText(reply),
        calls: toolCalls(reply),
        // Waiting for the free quota says nothing about how fast Genie is.
        ms: Math.round(performance.now() - start - (setup.waited() - waitedBefore)),
        llmCalls: reply.metadata?.llm_calls ?? 0,
        inputTokens: reply.metadata?.input_tokens ?? 0,
        outputTokens: reply.metadata?.output_tokens ?? 0,
      });
      text = nextUserMessage(intent, history);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
      break;
    }
  }
  const { orders } = await callApi<{ orders: Order[] }>(setup.apiUrl, '/orders', { token });
  return { turns, orders, error };
}
