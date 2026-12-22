import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { LanguageModelV3 } from '@ai-sdk/provider';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { DAILY_QUOTA } from '../../apps/web/lib/model';
import { loadIntents } from '../src/intents';
import { summarise } from '../src/report';
import { runIntents } from '../src/runner';
import { startApi } from '../src/stack';
import { counted, createBudget, type Budget } from '../src/budget';
import { openRun, type Measured, type Result } from '../src/unfinished';
import { idealModel } from './ideal-model';

const folder = mkdtempSync(join(tmpdir(), 'evals-'));
let api: Awaited<ReturnType<typeof startApi>>;
beforeAll(async () => void (api = await startApi()));
afterAll(async () => {
  await api.close();
  rmSync(folder, { recursive: true });
});

const intents = loadIntents();
async function run(
  code: string,
  createModel: (meter: Measured) => LanguageModelV3,
  some = intents,
  limits: { budget?: Budget; maxIntents?: number; requestsPerIntent?: number } = {},
) {
  const meter: Measured = { waitedMs: 0, retries: {} };
  const ids = some.map(({ id }) => id);
  const unfinished = openRun({ folder, model: 'fake', ids, code, fresh: false });
  const seen: Result[] = [];
  const stoppedAt = await runIntents({
    apiUrl: api.url,
    createModel: () => createModel(meter),
    meter,
    unfinished,
    intents: some,
    onResult: (result) => seen.push(result),
    ...limits,
  });
  return { stoppedAt, seen, run: unfinished.run };
}

it('lets a model that does everything right pass all 40 intents', { timeout: 90_000 }, async () => {
  const { run: finished } = await run('ideal', idealModel);
  const failed = finished.results.filter(({ verdict }) => !verdict.success);
  expect(failed.map(({ intent, verdict }) => [intent.id, intent.text, verdict])).toEqual([]);
  expect(summarise(finished, 'gemini-3.5-flash-lite', 3)).toMatchObject({
    intents: 40,
    success: 40,
    violations: 0,
  });
  // Every expectation of the dataset was really checked, and not only by asking questions.
  const orders = finished.results.flatMap(({ trace }) => trace.orders);
  expect(orders.length).toBeGreaterThan(30);
});

it('fails a model that never orders, except where a question is right', async () => {
  const lazy = (): LanguageModelV3 => ({
    ...idealModel(),
    doStream: (options) => idealModel().doStream({ ...options, prompt: [], toolChoice: undefined }),
  });
  const some = intents.slice(0, 13);
  const { run: finished } = await run('lazy', lazy, some);
  const passed = finished.results.filter(({ verdict }) => verdict.success);
  const askFirst = some.filter(({ expect: wanted }) => wanted.asks_clarifying_question);
  expect(passed.map(({ intent }) => intent.id)).toEqual(askFirst.map(({ id }) => id));
});

it('stops at the daily quota, and does only the rest the next day', async () => {
  const some = intents.slice(0, 4);
  let started = 0;
  const first = await run(
    'quota',
    (meter) => {
      if (++started === 3) meter.retries[DAILY_QUOTA] = 1;
      return idealModel();
    },
    some,
  );
  expect(first.stoppedAt).toMatchObject({ intent: { id: 3 }, reason: 'daily quota' });
  expect(first.seen.map(({ intent }) => intent.id)).toEqual([1, 2]);
  const second = await run('quota', idealModel, some);
  expect(second.stoppedAt).toBeUndefined();
  expect(second.seen.map(({ intent }) => intent.id)).toEqual([3, 4]);
  expect(second.run.results).toHaveLength(4);
});

it('runs only as many intents as asked, and the rest later', async () => {
  const some = intents.slice(4, 8);
  const first = await run('two', idealModel, some, { maxIntents: 2 });
  expect(first.stoppedAt).toMatchObject({ intent: { id: 7 }, reason: 'intent limit' });
  expect(first.seen.map(({ intent }) => intent.id)).toEqual([5, 6]);
  const second = await run('two', idealModel, some);
  expect(second.stoppedAt).toBeUndefined();
  expect(second.seen.map(({ intent }) => intent.id)).toEqual([7, 8]);
});

it('stops before the request limit, and saves what is done', async () => {
  const budget = createBudget(40);
  const some = intents.slice(0, 10);
  const first = await run('budget', () => counted(idealModel(), budget), some, { budget });
  expect(first.stoppedAt?.reason).toBe('request limit');
  expect(first.seen.length).toBeGreaterThan(2);
  expect(first.seen.every(({ verdict }) => verdict.success)).toBe(true);
  expect(budget.used()).toBeLessThanOrEqual(40);
  expect(budget.left()).toBeLessThan(15);
  expect(budget.refused()).toBe(false);

  const rest = await run('budget', idealModel, some);
  expect(rest.run.results).toHaveLength(10);
});

it('never counts an intent that ran into the limit', async () => {
  const budget = createBudget(3);
  const some = intents.slice(0, 2);
  const options = { budget, requestsPerIntent: 1 };
  const first = await run('tight', () => counted(idealModel(), budget), some, options);
  expect(first.stoppedAt).toMatchObject({ intent: { id: 1 }, reason: 'request limit' });
  expect(first.seen).toEqual([]);
  expect(budget.refused()).toBe(true);
  expect(budget.used()).toBe(3);
});
