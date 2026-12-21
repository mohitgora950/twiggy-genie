import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadIntents } from '../src/intents';
import { codeVersion, openRun, type Result } from '../src/unfinished';

let folder: string;
beforeEach(() => (folder = mkdtempSync(join(tmpdir(), 'evals-'))));
afterEach(() => rmSync(folder, { recursive: true }));

const intents = loadIntents().slice(0, 4);
const result = (index: number): Result => {
  const intent = intents[index];
  if (!intent) throw new Error('No intent');
  const verdict = { success: true, violations: [], failed: [] };
  return { intent, verdict, trace: { turns: [], orders: [] } };
};
const open = (change: Partial<Parameters<typeof openRun>[0]> = {}) =>
  openRun({ folder, model: 'gemini', ids: [1, 2, 3, 4], code: 'v1', fresh: false, ...change });
const ids = (results: Result[]) => results.map(({ intent }) => intent.id);

describe('an unfinished run', () => {
  it('goes on after the last finished intent, with everything measured so far', () => {
    const first = open();
    expect(first.resumed).toBe(false);
    first.save(result(0), { waitedMs: 100, retries: { overload: 1 } });
    first.save(result(1), { waitedMs: 50, retries: { overload: 1, silence: 2 } });

    const second = open();
    expect(second.resumed).toBe(true);
    expect(ids(second.run.results)).toEqual([1, 2]);
    expect(second.remaining(intents).map(({ id }) => id)).toEqual([3, 4]);
    second.save(result(2), { waitedMs: 7, retries: { silence: 1 } });
    expect(open().run).toMatchObject({
      sittings: 3,
      waitedMs: 157,
      retries: { overload: 2, silence: 3 },
    });
  });

  it('is gone once the run is complete', () => {
    const run = open();
    run.save(result(0), { waitedMs: 0, retries: {} });
    run.finish();
    expect(readdirSync(folder)).toEqual([]);
    expect(open().resumed).toBe(false);
  });

  it('leaves nothing behind when it stops before the first intent is done', () => {
    open();
    expect(readdirSync(folder)).toEqual([]);
  });

  it('is never mixed with another model or another choice of intents', () => {
    open().save(result(0), { waitedMs: 0, retries: {} });
    expect(open({ model: 'other' }).resumed).toBe(false);
    expect(open({ ids: [1, 2] }).resumed).toBe(false);
    expect(open({ ids: [4, 3, 2, 1] }).resumed).toBe(true);
  });

  it('is refused, but kept, when the code has changed since', () => {
    open().save(result(0), { waitedMs: 0, retries: {} });
    expect(() => open({ code: 'v2' })).toThrow(/code has changed.*--fresh/s);
    expect(ids(open().run.results)).toEqual([1]);
  });

  it('starts over with --fresh', () => {
    open().save(result(0), { waitedMs: 0, retries: {} });
    const fresh = open({ code: 'v2', fresh: true });
    expect(fresh.resumed).toBe(false);
    expect(open().resumed).toBe(false);
    expect(fresh.remaining(intents)).toHaveLength(4);
    fresh.save(result(1), { waitedMs: 0, retries: {} });
    expect(ids(open({ code: 'v2' }).run.results)).toEqual([2]);
  });

  it('says so when its file is damaged', () => {
    open().save(result(0), { waitedMs: 0, retries: {} });
    const [name = ''] = readdirSync(folder);
    writeFileSync(join(folder, name), '{"code":"v1","res');
    expect(() => open()).toThrow(/cannot be read.*--fresh/s);
    expect(open({ fresh: true }).resumed).toBe(false);
  });
});

it('gives the code a version that stays the same until the code changes', () => {
  expect(codeVersion()).toMatch(/^[0-9a-f]{12}$/);
  expect(codeVersion()).toBe(codeVersion());
});
