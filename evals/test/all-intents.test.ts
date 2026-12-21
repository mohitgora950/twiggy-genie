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
  expect(first.stoppedAt?.id).toBe(3);
  expect(first.seen.map(({ intent }) => intent.id)).toEqual([1, 2]);
  const second = await run('quota', idealModel, some);
  expect(second.stoppedAt).toBeUndefined();
  expect(second.seen.map(({ intent }) => intent.id)).toEqual([3, 4]);
  expect(second.run.results).toHaveLength(4);
});
