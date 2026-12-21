import { createGoogleGenerativeAI } from '@ai-sdk/google';
import {
  APICallError,
  type LanguageModelV3,
  type LanguageModelV3CallOptions,
  type LanguageModelV3StreamPart,
  type LanguageModelV3StreamResult,
} from '@ai-sdk/provider';

/** Every model was busy for as long as we were willing to wait. */
export class ModelBusyError extends Error {
  constructor(cause: unknown) {
    super('All language models are busy or out of quota', { cause });
  }
}

/** The model accepted the request but sent nothing useful. Trying again usually helps. */
class BadReplyError extends Error {}

export interface RetryOptions {
  /** How long one turn may wait for a free model, in total. */
  maxWaitMs: number;
  /** How long a model may stay silent before we give up on it. */
  silenceMs: number;
  sleep?: (ms: number) => Promise<unknown>;
  /** Hears about every failed try, for the log. */
  onFailure?: (model: string, reason: string) => void;
}

const RETRY_STATUS = [408, 429, 500, 502, 503, 504];
const MAX_BACKOFF_MS = 30_000;

/** How long to wait before the next try. Infinity: not today. Undefined: retrying cannot help. */
export function retryDelay(error: unknown, attempt: number): number | undefined {
  const backoff = Math.min(1000 * 2 ** attempt, MAX_BACKOFF_MS) * (1 + Math.random() / 4);
  if (error instanceof BadReplyError) return backoff;
  if (!APICallError.isInstance(error)) return undefined;
  if (error.statusCode !== undefined && !RETRY_STATUS.includes(error.statusCode)) return undefined;
  const body = error.responseBody ?? '';
  // Gemini says which quota ran out. A daily one will not come back in this turn.
  if (error.statusCode === 429 && /PerDay/i.test(body)) return Infinity;
  const seconds =
    /"retryDelay":\s*"([\d.]+)s"/.exec(body)?.[1] ?? error.responseHeaders?.['retry-after'];
  return Math.max(seconds ? Number(seconds) * 1000 || 0 : 0, backoff);
}

/** Until one of these arrives the user has seen nothing, so we can still start again. */
const CONTENT = ['text-delta', 'tool-call'];

/** Starts a stream and waits for real content, so a failure up to there can be retried. */
async function startStream(
  model: LanguageModelV3,
  options: LanguageModelV3CallOptions,
  silenceMs: number,
): Promise<LanguageModelV3StreamResult> {
  const silence = new AbortController();
  const signals = [silence.signal, ...(options.abortSignal ? [options.abortSignal] : [])];
  async function orSilence<T>(work: PromiseLike<T>): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new BadReplyError(`${model.modelId} did not answer within ${silenceMs} ms`));
        silence.abort();
      }, silenceMs);
    });
    try {
      return await Promise.race([work, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  const result = await orSilence(
    model.doStream({ ...options, abortSignal: AbortSignal.any(signals) }),
  );
  const reader = result.stream.getReader();
  const seen: LanguageModelV3StreamPart[] = [];
  for (;;) {
    const { done, value } = await orSilence(reader.read());
    if (value?.type === 'error') throw value.error;
    if (done || value.type === 'finish') {
      throw new BadReplyError(`${model.modelId} sent an empty reply`);
    }
    seen.push(value);
    if (CONTENT.includes(value.type)) break;
  }

  const stream = new ReadableStream<LanguageModelV3StreamPart>({
    start: (controller) => seen.forEach((part) => controller.enqueue(part)),
    async pull(controller) {
      try {
        const { done, value } = await orSilence(reader.read());
        if (done) controller.close();
        else controller.enqueue(value);
      } catch (error) {
        controller.error(error);
      }
    },
    cancel: (reason) => reader.cancel(reason),
  });
  return { ...result, stream };
}

/** Never includes the request, which holds the user's messages. */
function describe(error: unknown): string {
  if (APICallError.isInstance(error)) return `status ${error.statusCode ?? 'none'}`;
  return error instanceof Error ? error.message.slice(0, 200) : 'unknown error';
}

/**
 * One model made of several. The first is preferred. When it is rate limited, overloaded,
 * silent or sends nothing, the next one is tried at once, and then we wait and try again.
 */
export function withRetry(models: LanguageModelV3[], options: RetryOptions): LanguageModelV3 {
  const [first] = models;
  if (!first) throw new Error('No language model is configured');
  const {
    maxWaitMs,
    silenceMs,
    sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
  } = options;
  let waitLeft = maxWaitMs;

  async function firstToAnswer<T>(
    ask: (model: LanguageModelV3) => PromiseLike<T>,
    signal: AbortSignal | undefined,
  ): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      let wait = Infinity;
      let lastError: unknown;
      for (const model of models) {
        try {
          return await ask(model);
        } catch (error) {
          if (signal?.aborted) throw error;
          options.onFailure?.(model.modelId, describe(error));
          const delay = retryDelay(error, attempt);
          if (delay === undefined) throw error;
          wait = Math.min(wait, delay);
          lastError = error;
        }
      }
      if (wait > waitLeft) throw new ModelBusyError(lastError);
      waitLeft -= wait;
      await sleep(wait);
      signal?.throwIfAborted();
    }
  }

  return {
    specificationVersion: 'v3',
    provider: first.provider,
    modelId: models.map((model) => model.modelId).join(','),
    supportedUrls: {},
    doGenerate: (call) =>
      firstToAnswer((model) => model.doGenerate(call), call.abortSignal ?? undefined),
    doStream: (call) =>
      firstToAnswer((model) => startStream(model, call, silenceMs), call.abortSignal ?? undefined),
  };
}

/** `names` is LLM_MODEL: one Gemini model, or several separated by commas. */
export function geminiModels(apiKey: string, names: string): LanguageModelV3[] {
  const google = createGoogleGenerativeAI({ apiKey });
  return names
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean)
    .map((name) => google(name));
}
