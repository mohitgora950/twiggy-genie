import { createGoogleGenerativeAI } from '@ai-sdk/google';
import {
  APICallError,
  type LanguageModelV3,
  type LanguageModelV3CallOptions,
  type LanguageModelV3StreamPart,
  type LanguageModelV3StreamResult,
  type LanguageModelV3Usage,
} from '@ai-sdk/provider';

/** Every model was busy for as long as we were willing to wait. */
export class ModelBusyError extends Error {
  constructor(cause: unknown) {
    super('All language models are busy or out of quota', { cause });
  }
}

/** Every model has used up its daily quota, so waiting a minute cannot help. */
export class DailyQuotaError extends ModelBusyError {}

/** The model accepted the request but sent nothing useful. Trying again usually helps. */
class BadReplyError extends Error {}

export interface RetryOptions {
  /** How long one turn may wait for a free model, in total. */
  maxWaitMs: number;
  /** How long a model may stay silent before we give up on it. */
  silenceMs: number;
  /**
   * No new try starts later than this after the first one. Waiting for a silent model does not
   * count in maxWaitMs, so without it a turn could outlive the server's time limit, and the
   * text our own code adds at the end would never reach the user.
   */
  deadlineMs?: number;
  sleep?: (ms: number) => Promise<unknown>;
  /** Hears about every failed try, for the log. */
  onFailure?: (model: string, reason: string) => void;
}

const RETRY_STATUS = [408, 429, 500, 502, 503, 504];
const MAX_BACKOFF_MS = 30_000;

export const DAILY_QUOTA = 'the daily quota is used up';

/** Gemini says which quota ran out. A daily one will not come back in this turn. */
function isDailyQuota(error: unknown): boolean {
  return (
    APICallError.isInstance(error) &&
    error.statusCode === 429 &&
    /PerDay/i.test(error.responseBody ?? '')
  );
}

/** How long to wait before the next try. Infinity: not today. Undefined: retrying cannot help. */
export function retryDelay(error: unknown, attempt: number): number | undefined {
  const backoff = Math.min(1000 * 2 ** attempt, MAX_BACKOFF_MS) * (1 + Math.random() / 4);
  if (error instanceof BadReplyError) return backoff;
  if (!APICallError.isInstance(error)) return undefined;
  if (error.statusCode !== undefined && !RETRY_STATUS.includes(error.statusCode)) return undefined;
  if (isDailyQuota(error)) return Infinity;
  const body = error.responseBody ?? '';
  const seconds =
    /"retryDelay":\s*"([\d.]+)s"/.exec(body)?.[1] ?? error.responseHeaders?.['retry-after'];
  return Math.max(seconds ? Number(seconds) * 1000 || 0 : 0, backoff);
}

/** Until one of these arrives the user has seen nothing, so we can still start again. */
const CONTENT = ['text-delta', 'tool-call'];

interface Answer {
  modelId: string;
  result: LanguageModelV3StreamResult;
  /** The next part, or undefined at the end. Fails on an error, and on a silent model. */
  next: () => Promise<LanguageModelV3StreamPart | undefined>;
}

/** Starts a stream and waits for real content, so a failure up to there can be retried. */
async function startAnswer(
  model: LanguageModelV3,
  options: LanguageModelV3CallOptions,
  silenceMs: number,
): Promise<Answer> {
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
  async function read() {
    const { value } = await orSilence(reader.read());
    if (value?.type === 'error') throw value.error;
    return value;
  }
  const seen: LanguageModelV3StreamPart[] = [];
  for (;;) {
    const part = await read();
    if (!part || part.type === 'finish') {
      throw new BadReplyError(`${model.modelId} sent an empty reply`);
    }
    seen.push(part);
    if (CONTENT.includes(part.type)) break;
  }
  return { modelId: model.modelId, result, next: async () => seen.shift() ?? read() };
}

const UNKNOWN_USAGE: LanguageModelV3Usage = {
  inputTokens: {
    total: undefined,
    noCache: undefined,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: undefined, text: undefined, reasoning: undefined },
};

/**
 * Passes an answer on. If it breaks off in the middle, `askAgain` gets a new one. Text that
 * was already sent stays, marked with "…". A tool that already ran is never asked for twice.
 */
async function* withoutBreaks(
  answer: Answer,
  askAgain: (failed: Answer, error: unknown) => Promise<Answer>,
): AsyncGenerator<LanguageModelV3StreamPart, undefined> {
  let openText: string | undefined;
  let calledTool = false;
  for (;;) {
    try {
      const part = await answer.next();
      if (!part) return;
      if (part.type === 'text-start') openText = part.id;
      if (part.type === 'text-end') openText = undefined;
      if (part.type === 'tool-call') calledTool = true;
      yield part;
    } catch (error) {
      if (!calledTool) answer = await askAgain(answer, error);
      if (openText !== undefined) {
        yield { type: 'text-delta', id: openText, delta: ' …' };
        yield { type: 'text-end', id: openText };
        openText = undefined;
      }
      if (calledTool) {
        const finishReason = { unified: 'tool-calls' as const, raw: undefined };
        yield { type: 'finish', usage: UNKNOWN_USAGE, finishReason };
        return;
      }
    }
  }
}

function toStream<T>(parts: AsyncGenerator<T, undefined>): ReadableStream<T> {
  return new ReadableStream<T>({
    async pull(controller) {
      try {
        const { done, value } = await parts.next();
        if (done) controller.close();
        else controller.enqueue(value);
      } catch (error) {
        controller.error(error);
      }
    },
  });
}

/** Never includes the request, which holds the user's messages. */
function describe(error: unknown): string {
  if (isDailyQuota(error)) return DAILY_QUOTA;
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
    deadlineMs = Infinity,
    onFailure,
    sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
  } = options;
  let waitLeft = maxWaitMs;
  const startedAt = Date.now();
  /** False if a try that started after `ms` could still be silent at the deadline. */
  const inTime = (ms = 0) => Date.now() - startedAt + ms + silenceMs <= deadlineMs;

  /** Reports a failure and says how long to wait. Throws if waiting cannot help. */
  function delayAfter(error: unknown, modelId: string, attempt: number, signal?: AbortSignal) {
    if (signal?.aborted) throw error;
    onFailure?.(modelId, describe(error));
    const delay = retryDelay(error, attempt);
    if (delay === undefined) throw error;
    return delay;
  }

  async function pause(ms: number, cause: unknown, signal?: AbortSignal): Promise<void> {
    if (ms > waitLeft || !inTime(ms)) throw new ModelBusyError(cause);
    waitLeft -= ms;
    await sleep(ms);
    signal?.throwIfAborted();
  }

  async function firstToAnswer<T>(
    ask: (model: LanguageModelV3) => PromiseLike<T>,
    signal: AbortSignal | undefined,
  ): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      let wait = Infinity;
      let lastError: unknown;
      for (const model of models) {
        if (!inTime()) throw new ModelBusyError(lastError);
        try {
          return await ask(model);
        } catch (error) {
          wait = Math.min(wait, delayAfter(error, model.modelId, attempt, signal));
          lastError = error;
        }
      }
      if (wait === Infinity) throw new DailyQuotaError(lastError);
      await pause(wait, lastError, signal);
    }
  }

  return {
    specificationVersion: 'v3',
    provider: first.provider,
    modelId: models.map((model) => model.modelId).join(','),
    supportedUrls: {},
    doGenerate: (call) =>
      firstToAnswer((model) => model.doGenerate(call), call.abortSignal ?? undefined),
    async doStream(call) {
      const signal = call.abortSignal ?? undefined;
      const start = () => firstToAnswer((model) => startAnswer(model, call, silenceMs), signal);
      let breaks = 0;
      const answer = await start();
      const parts = withoutBreaks(answer, async ({ modelId }, error) => {
        await pause(delayAfter(error, modelId, breaks++, signal), error, signal);
        return start();
      });
      return { ...answer.result, stream: toStream(parts) };
    },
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
