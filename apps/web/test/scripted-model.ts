import type {
  LanguageModelV3,
  LanguageModelV3CallOptions,
  LanguageModelV3StreamPart,
} from '@ai-sdk/provider';
import { readUIMessageStream, type UIMessageChunk } from 'ai';
import { convertArrayToReadableStream } from 'ai/test';
import type { GenieMessage } from '../lib/types';

/** One step of a scripted model: text, tool calls, a failure, or text that breaks off. */
export type Step = string | [name: string, args: object | string][] | Error | { cutOff: string };
const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};

function brokenStream(text: string): ReadableStream<LanguageModelV3StreamPart> {
  const parts: LanguageModelV3StreamPart[] = [
    { type: 'text-start', id: 't' },
    { type: 'text-delta', id: 't', delta: text },
  ];
  return new ReadableStream({
    pull(controller) {
      const part = parts.shift();
      if (part) controller.enqueue(part);
      else controller.error(new Error('the connection was cut'));
    },
  });
}

/** A model that plays the given steps in order, whatever it is asked. */
export function scripted(...steps: Step[]) {
  const seen: LanguageModelV3CallOptions[] = [];
  const model: LanguageModelV3 = {
    specificationVersion: 'v3',
    provider: 'fake',
    modelId: 'fake',
    supportedUrls: {},
    doGenerate: () => Promise.reject(new Error('unused')),
    async doStream(options) {
      const step = steps[seen.length] ?? 'The script is over.';
      seen.push(options);
      if (step instanceof Error) throw step;
      if (typeof step === 'object' && 'cutOff' in step)
        return { stream: brokenStream(step.cutOff) };
      const parts: LanguageModelV3StreamPart[] =
        typeof step === 'string'
          ? [
              { type: 'text-start', id: 't' },
              { type: 'text-delta', id: 't', delta: step },
              { type: 'text-end', id: 't' },
            ]
          : step.map(([toolName, args], i) => ({
              type: 'tool-call',
              toolCallId: `${seen.length}-${i}`,
              toolName,
              input: typeof args === 'string' ? args : JSON.stringify(args),
            }));
      const reason = typeof step === 'string' ? 'stop' : 'tool-calls';
      return {
        stream: convertArrayToReadableStream([
          { type: 'stream-start', warnings: [] },
          ...parts,
          { type: 'finish', usage, finishReason: { unified: reason, raw: reason } },
        ] as LanguageModelV3StreamPart[]),
      };
    },
  };
  const offered = (call: number) => (seen[call]?.tools ?? []).map((t) => t.name);
  return { model, seen, offered };
}

/** Reads a streamed reply to its end, as the chat page does. */
export async function readReply(stream: ReadableStream<UIMessageChunk>): Promise<GenieMessage> {
  let reply: GenieMessage | undefined;
  for await (const message of readUIMessageStream<GenieMessage>({
    stream: stream as never,
    terminateOnError: true,
  })) {
    reply = message;
  }
  if (!reply) throw new Error('No reply');
  return reply;
}
