import {
  APICallError,
  type LanguageModelV3,
  type LanguageModelV3StreamPart,
} from '@ai-sdk/provider';
import { convertArrayToReadableStream, convertReadableStreamToArray } from 'ai/test';
import { describe, expect, it } from 'vitest';
import {
  DAILY_QUOTA,
  DailyQuotaError,
  geminiModels,
  ModelBusyError,
  retryDelay,
  withRetry,
} from '../lib/model';

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};
const finish: LanguageModelV3StreamPart = {
  type: 'finish',
  usage,
  finishReason: { unified: 'stop', raw: 'STOP' },
};
const hello: LanguageModelV3StreamPart[] = [
  { type: 'stream-start', warnings: [] },
  { type: 'text-start', id: '1' },
  { type: 'text-delta', id: '1', delta: 'hello' },
  { type: 'text-end', id: '1' },
  finish,
];

function apiError(statusCode: number | undefined, responseBody = '', headers = {}) {
  return new APICallError({
    message: `status ${statusCode}`,
    url: 'https://example.test',
    requestBodyValues: {},
    statusCode,
    responseBody,
    responseHeaders: headers,
    isRetryable: true,
  });
}

/** Plays the given answers in order: an error, stream parts, or silence. */
function fakeModel(modelId: string, answers: (Error | LanguageModelV3StreamPart[] | 'silence')[]) {
  const calls: number[] = [];
  const model: LanguageModelV3 = {
    specificationVersion: 'v3',
    provider: 'fake',
    modelId,
    supportedUrls: {},
    doGenerate: () => Promise.reject(new Error('unused')),
    async doStream() {
      calls.push(calls.length);
      const answer = answers[Math.min(calls.length, answers.length) - 1] ?? hello;
      if (answer instanceof Error) throw answer;
      if (answer === 'silence') return new Promise(() => undefined);
      return { stream: convertArrayToReadableStream(answer) };
    },
  };
  return { model, calls };
}

function retrying(models: LanguageModelV3[], maxWaitMs = 60_000) {
  const waits: number[] = [];
  const model = withRetry(models, {
    maxWaitMs,
    silenceMs: 50,
    sleep: async (ms) => void waits.push(ms),
  });
  const read = async (abortSignal?: AbortSignal) => {
    const { stream } = await model.doStream({ prompt: [], abortSignal });
    const parts = await convertReadableStreamToArray(stream);
    return parts.map((part) => (part.type === 'text-delta' ? part.delta : '')).join('');
  };
  return { read, waits };
}

describe('retryDelay', () => {
  it('waits as long as Gemini asks for', () => {
    const body = '{"error":{"details":[{"retryDelay": "34.5s"}]}}';
    expect(retryDelay(apiError(429, body), 0)).toBe(34_500);
    expect(retryDelay(apiError(429, '', { 'retry-after': '20' }), 0)).toBe(20_000);
  });

  it('backs off longer each time when no delay is given', () => {
    const delays = [0, 1, 2, 3].map((attempt) => retryDelay(apiError(503), attempt) ?? 0);
    expect(delays[0]).toBeGreaterThanOrEqual(1000);
    expect(delays[1]).toBeGreaterThanOrEqual(2000);
    expect(delays[3]).toBeGreaterThanOrEqual(8000);
    expect(retryDelay(apiError(503), 50)).toBeLessThanOrEqual(37_500);
  });

  it('does not wait for a daily quota or retry a wrong request', () => {
    const daily = '{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}';
    expect(retryDelay(apiError(429, daily), 0)).toBe(Infinity);
    expect(retryDelay(apiError(400), 0)).toBeUndefined();
    expect(retryDelay(apiError(401), 0)).toBeUndefined();
    expect(retryDelay(new Error('bug'), 0)).toBeUndefined();
  });

  it('retries when the network fails', () => {
    expect(retryDelay(apiError(undefined), 0)).toBeGreaterThan(0);
  });
});

describe('withRetry', () => {
  it('answers after a rate limit and an overload', async () => {
    const { model, calls } = fakeModel('a', [apiError(429), apiError(503), hello]);
    const { read, waits } = retrying([model]);
    expect(await read()).toBe('hello');
    expect(calls).toHaveLength(3);
    expect(waits).toHaveLength(2);
  });

  it('switches to the next model at once, without waiting', async () => {
    const busy = fakeModel('a', [apiError(429)]);
    const { read, waits } = retrying([busy.model, fakeModel('b', [hello]).model]);
    expect(await read()).toBe('hello');
    expect(waits).toEqual([]);
  });

  it('gives up on a silent model', async () => {
    const { read } = retrying([fakeModel('a', ['silence']).model, fakeModel('b', [hello]).model]);
    expect(await read()).toBe('hello');
  });

  it('retries an empty reply and an error inside the stream', async () => {
    const start: LanguageModelV3StreamPart = { type: 'stream-start', warnings: [] };
    const answers = [
      [start, finish],
      [start, { type: 'error' as const, error: apiError(503) }],
      hello,
    ];
    expect(await retrying([fakeModel('a', answers).model]).read()).toBe('hello');
  });

  it('retries a model that starts to write but breaks off before the first word', async () => {
    const start: LanguageModelV3StreamPart[] = [
      { type: 'stream-start', warnings: [] },
      { type: 'text-start', id: '1' },
      { type: 'error', error: apiError(503) },
    ];
    expect(await retrying([fakeModel('a', [start, hello]).model]).read()).toBe('hello');
  });

  const half: LanguageModelV3StreamPart[] = [
    { type: 'text-start', id: '1' },
    { type: 'text-delta', id: '1', delta: 'hel' },
    { type: 'error', error: apiError(503) },
  ];

  it('asks again when a reply breaks off, and keeps what was already shown', async () => {
    const { model, calls } = fakeModel('a', [half, half, hello]);
    expect(await retrying([model]).read()).toBe('hel …hel …hello');
    expect(calls).toHaveLength(3);
  });

  it('gives up on a model that breaks off every time', async () => {
    await expect(retrying([fakeModel('a', [half]).model], 10_000).read()).rejects.toBeInstanceOf(
      ModelBusyError,
    );
  });

  it('never asks again after a tool call, because the tool already ran', async () => {
    const call: LanguageModelV3StreamPart = {
      type: 'tool-call',
      toolCallId: 't1',
      toolName: 'add_to_cart',
      input: '{}',
    };
    const { model, calls } = fakeModel('a', [[call, { type: 'error', error: apiError(503) }]]);
    const retried = withRetry([model], { maxWaitMs: 60_000, silenceMs: 50 });
    const { stream } = await retried.doStream({ prompt: [] });
    expect(await convertReadableStreamToArray(stream)).toEqual([
      call,
      expect.objectContaining({ type: 'finish' }),
    ]);
    expect(calls).toHaveLength(1);
  });

  it('stops when the wait would be too long', async () => {
    const { model, calls } = fakeModel('a', [apiError(429)]);
    await expect(retrying([model], 10_000).read()).rejects.toBeInstanceOf(ModelBusyError);
    expect(calls.length).toBeLessThan(6);
  });

  it('starts no new try after the deadline, also while models stay silent', async () => {
    const silent = fakeModel('a', ['silence']);
    const model = withRetry([silent.model], {
      maxWaitMs: 60_000,
      silenceMs: 50,
      deadlineMs: 120,
      sleep: async () => undefined,
    });
    await expect(model.doStream({ prompt: [] })).rejects.toBeInstanceOf(ModelBusyError);
    // Without the deadline it tries about ten times before the 60 seconds of waiting are used.
    expect(silent.calls.length).toBeLessThanOrEqual(2);
  });

  it('names a daily quota in the log, and does not wait for it', async () => {
    const reasons: string[] = [];
    const quota = apiError(429, '{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}');
    const model = withRetry([fakeModel('a', [quota]).model], {
      maxWaitMs: 60_000,
      silenceMs: 50,
      onFailure: (_, reason) => reasons.push(reason),
    });
    await expect(model.doStream({ prompt: [] })).rejects.toBeInstanceOf(ModelBusyError);
    expect(reasons).toEqual([DAILY_QUOTA]);
  });

  it('says that the day is over only when every model has used its daily quota', async () => {
    const day = apiError(429, '{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}');
    const minute = apiError(429, '{"quotaId":"GenerateRequestsPerMinutePerProjectPerModel"}');
    const failure = (...errors: Error[]) =>
      retrying(errors.map((error, i) => fakeModel(`m${i}`, [error]).model))
        .read()
        .catch((error: unknown) => error);
    expect(await failure(day, day)).toBeInstanceOf(DailyQuotaError);
    for (const errors of [[minute], [day, minute], [minute, day], [day, apiError(503)]]) {
      const error = await failure(...errors);
      expect(error).toBeInstanceOf(ModelBusyError);
      expect(error).not.toBeInstanceOf(DailyQuotaError);
    }
  });

  it('reports a wrong key at once', async () => {
    const { model, calls } = fakeModel('a', [apiError(401)]);
    await expect(retrying([model]).read()).rejects.toThrow('status 401');
    expect(calls).toHaveLength(1);
  });

  it('stops when the user leaves', async () => {
    const { model, calls } = fakeModel('a', [apiError(429)]);
    await expect(retrying([model]).read(AbortSignal.abort())).rejects.toThrow();
    expect(calls).toHaveLength(1);
  });
});

it('reads one or several model names', () => {
  expect(geminiModels('key', 'one').map((m) => m.modelId)).toEqual(['one']);
  expect(geminiModels('key', ' one, two ,').map((m) => m.modelId)).toEqual(['one', 'two']);
});
