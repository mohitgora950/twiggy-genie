import type { GenieMessage } from '../lib/types';

type Part = GenieMessage['parts'][number];
let count = 0;

export function user(text: string): GenieMessage {
  return { id: `m${++count}`, role: 'user', parts: [{ type: 'text', text }] };
}

/** A finished tool call, as it is stored in the chat. */
export function tool(name: string, output: unknown, input: Record<string, unknown> = {}): Part {
  return {
    type: `tool-${name}`,
    toolCallId: `t${++count}`,
    state: 'output-available',
    input,
    output,
  };
}

export function assistant(...parts: (Part | string)[]): GenieMessage {
  return {
    id: `m${++count}`,
    role: 'assistant',
    parts: parts.map((part) => (typeof part === 'string' ? { type: 'text', text: part } : part)),
  };
}
