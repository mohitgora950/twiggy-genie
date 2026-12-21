import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadIntents } from '../src/intents';
import {
  costInDollars,
  officialRuns,
  percentile,
  renderReport,
  summarise,
  writeReport,
  type FinishedRun,
} from '../src/report';
import type { Run } from '../src/unfinished';

const intents = loadIntents();

/** A run of `count` intents in which the given ones failed. Each has one reply of 1 to n seconds. */
function finished(date: string, failed: number[] = [], count = 40, code = 'v2'): FinishedRun {
  const run: Run = {
    code,
    started: date,
    sittings: 1,
    waitedMs: 0,
    retries: {},
    results: intents.slice(0, count).map((intent, i) => ({
      intent,
      verdict: {
        success: !failed.includes(intent.id),
        violations: failed.includes(intent.id) ? ['Pav Bhaji (D1) contains dairy'] : [],
        failed: failed.includes(intent.id) ? ['no_allergen'] : [],
      },
      trace: {
        turns: [
          {
            user: 'hi',
            reply: 'x',
            calls: [{ name: 'view_cart', input: {}, output: {} }],
            ms: (i + 1) * 1000,
            llmCalls: 2,
            inputTokens: 10_000,
            outputTokens: 100,
          },
        ],
        orders: [],
      },
    })),
  };
  const summary = { ...summarise(run, 'gemini-3.5-flash-lite', 3), date };
  return { summary, results: run.results };
}

describe('the numbers', () => {
  it('counts success, violations, tool calls, time, tokens and cost', () => {
    expect(finished('2026-12-22T10:00:00Z', [5]).summary).toMatchObject({
      intents: 40,
      success: 39,
      violations: 1,
      average_tool_calls: 1,
      latency_p50_ms: 20_000,
      latency_p95_ms: 38_000,
      llm_calls: 80,
      input_tokens: 400_000,
      output_tokens: 4000,
      cost_usd: 0.13,
    });
  });

  it('knows the percentiles of short lists', () => {
    expect(percentile([], 0.5)).toBe(0);
    expect(percentile([7], 0.95)).toBe(7);
    expect(percentile([3, 1, 2], 0.5)).toBe(2);
    expect(percentile([1, 2, 3, 4], 0.95)).toBe(4);
  });

  it('gives no cost for a model without a known price', () => {
    expect(costInDollars('something-new', 1000, 1000)).toBeNull();
  });
});

describe('the report', () => {
  let folder: string;
  beforeEach(() => (folder = mkdtempSync(join(tmpdir(), 'report-'))));
  afterEach(() => rmSync(folder, { recursive: true }));
  const save = (name: string, run: unknown) =>
    writeFileSync(join(folder, `${name}.json`), JSON.stringify(run));

  it('uses every complete run of the newest version, and nothing else', () => {
    save('2026-12-21T01', finished('2026-12-21T01:00:00Z', [], 40, 'v1'));
    save('2026-12-22T01', finished('2026-12-22T01:00:00Z', [5]));
    save('2026-12-22T02', finished('2026-12-22T02:00:00Z', [], 10));
    save('2026-12-23T01', finished('2026-12-23T01:00:00Z'));
    save('2026-12-21T00', { summary: { date: '2026-12-21', intents: 40 }, results: [] });
    save('unfinished-abc', { code: 'v2', results: [] });
    const runs = officialRuns(folder);
    expect(runs.map(({ summary }) => summary.success)).toEqual([39, 40]);
  });

  it('shows each run, the mean, the range and every failure', () => {
    const report = renderReport([
      finished('2026-12-22T01:00:00Z', [5]),
      finished('2026-12-22T03:00:00Z', [5, 6]),
      finished('2026-12-23T01:00:00Z'),
    ]);
    expect(report).toContain('All 40 sample requests, 3 runs');
    expect(report).toContain('2026-12-22 to 2026-12-23');
    expect(report).toContain('| 1 | 97.5% | 1 | 1.0 | 20.0 s | 38.0 s | 400k | 4k | $0.13 (₹12) |');
    expect(report).toMatch(/\*\*Mean\*\* \| 97\.5% \| 1 \|/);
    expect(report).toMatch(/\*\*Range\*\* \| 95\.0% to 100% \| 0 to 2 \|/);
    expect(report).toContain('| 2 of 3 | Pav Bhaji (D1) contains dairy; no_allergen |');
    expect(report).toContain('| 1 of 3 |');
  });

  it('says so when nothing failed, or when there is no run', () => {
    expect(renderReport([finished('2026-12-22T01:00:00Z')])).toContain('No request failed');
    expect(renderReport([])).toBe('No complete run yet.');
  });

  it('replaces only its own part of the README, again and again', async () => {
    const file = join(folder, 'README.md');
    const markers = ['<!-- eval-report:start -->', '<!-- eval-report:end -->'];
    writeFileSync(file, `# Title\n\n${markers.join('\nold\n')}\n\nThe rest.\n`);
    const report = renderReport([finished('2026-12-22T01:00:00Z', [5])]);
    await writeReport(file, report);
    await writeReport(file, report);
    const text = readFileSync(file, 'utf8');
    expect(text).toMatch(/^# Title\n\n<!-- eval-report:start -->\n\nAll 40/);
    expect(text).toMatch(/<!-- eval-report:end -->\n\nThe rest\.\n$/);
    expect(text).not.toContain('old');
    expect(text.split('Run |')).toHaveLength(2);
    await expect(writeReport(join(folder, 'none.md'), report)).rejects.toThrow();
    writeFileSync(file, 'no markers');
    await expect(writeReport(file, report)).rejects.toThrow('needs the lines');
  });
});
