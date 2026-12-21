import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { format, resolveConfig } from 'prettier';
import type { Result, Run } from './unfinished';

/** US dollars for a million tokens on the paid tier. From ai.google.dev/pricing, 21 Dec 2026. */
const PRICES: Record<string, { input: number; output: number }> = {
  'gemini-3.5-flash-lite': { input: 0.3, output: 2.5 },
};
/** On 21 Dec 2026. */
const RUPEES_PER_DOLLAR = 92.6;
/** Only a run of all sample intents counts as an official result. */
const ALL_INTENTS = 40;

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

export function costInDollars(model: string, input: number, output: number): number | null {
  const price = PRICES[model];
  if (!price) return null;
  return Number(((input * price.input + output * price.output) / 1_000_000).toFixed(4));
}

/** The value that `share` of all values do not exceed. */
export function percentile(values: number[], share: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)] ?? 0;
}

export function summarise(run: Run, model: string, promptVersion: number) {
  const { results } = run;
  const turns = results.flatMap(({ trace }) => trace.turns);
  const times = turns.map((turn) => turn.ms);
  const input = sum(turns.map((turn) => turn.inputTokens));
  const output = sum(turns.map((turn) => turn.outputTokens));
  const calls = sum(turns.map((turn) => turn.calls.length));
  return {
    date: new Date().toISOString(),
    started: run.started,
    sittings: run.sittings,
    code: run.code,
    model,
    prompt_version: promptVersion,
    intents: results.length,
    success: results.filter(({ verdict }) => verdict.success).length,
    violations: sum(results.map(({ verdict }) => verdict.violations.length)),
    average_tool_calls: Number((calls / Math.max(1, results.length)).toFixed(1)),
    latency_p50_ms: percentile(times, 0.5),
    latency_p95_ms: percentile(times, 0.95),
    llm_calls: sum(turns.map((turn) => turn.llmCalls)),
    input_tokens: input,
    output_tokens: output,
    cost_usd: costInDollars(model, input, output),
    waited_for_quota_ms: Math.round(run.waitedMs),
    retries: run.retries,
  };
}

export type Summary = ReturnType<typeof summarise>;
export interface FinishedRun {
  summary: Summary;
  results: Result[];
}

/**
 * All complete runs of the newest version, oldest first. Every one of them is used:
 * leaving out a bad run would make the numbers a lie.
 */
export function officialRuns(folder: string): FinishedRun[] {
  const runs = readdirSync(folder)
    .filter((name) => /^\d{4}-.*\.json$/.test(name))
    .map((name) => JSON.parse(readFileSync(join(folder, name), 'utf8')) as FinishedRun)
    .filter(({ summary }) => summary.code !== undefined && summary.intents === ALL_INTENTS)
    .sort((a, b) => a.summary.date.localeCompare(b.summary.date));
  const newest = runs.at(-1)?.summary;
  return runs.filter(
    ({ summary }) => summary.code === newest?.code && summary.model === newest.model,
  );
}

const row = (cells: (string | number)[]) => `| ${cells.join(' | ')} |`;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const percent = (share: number) => `${(share * 100).toFixed(share === 1 ? 0 : 1)}%`;
const thousands = (count: number) => `${Math.round(count / 1000)}k`;
const money = (dollars: number) =>
  `$${dollars.toFixed(2)} (₹${(dollars * RUPEES_PER_DOLLAR).toFixed(0)})`;

const COLUMNS: [title: string, value: (s: Summary) => number, show: (value: number) => string][] = [
  ['Success', (s) => s.success / s.intents, percent],
  ['Rule violations', (s) => s.violations, (n) => String(Number(n.toFixed(1)))],
  ['Tool calls per request', (s) => s.average_tool_calls, (n) => n.toFixed(1)],
  ['Reply time, median', (s) => s.latency_p50_ms, seconds],
  ['Reply time, 95th percentile', (s) => s.latency_p95_ms, seconds],
  ['Tokens in', (s) => s.input_tokens, thousands],
  ['Tokens out', (s) => s.output_tokens, thousands],
];

function failures(runs: FinishedRun[]): string {
  const failed = new Map<number, { text: string; reasons: Set<string>; times: number }>();
  for (const { intent, verdict } of runs.flatMap(({ results }) => results)) {
    if (verdict.success) continue;
    const entry = failed.get(intent.id) ?? {
      text: `${intent.text} (${intent.profile.city})`,
      reasons: new Set<string>(),
      times: 0,
    };
    entry.times++;
    [...verdict.violations, ...verdict.failed].forEach((reason) => entry.reasons.add(reason));
    failed.set(intent.id, entry);
  }
  if (failed.size === 0) return 'No request failed in any run.';
  return [
    'Requests that failed at least once:',
    '',
    row(['Id', 'Request', 'Failed', 'What was wrong']),
    row(['---', '---', '---', '---']),
    ...[...failed]
      .sort(([a], [b]) => a - b)
      .map(([id, { text, reasons, times }]) =>
        row([id, text, `${times} of ${runs.length}`, [...reasons].join('; ').replaceAll('|', '/')]),
      ),
  ].join('\n');
}

/** The table for the README: every run, then the mean and the range. */
export function renderReport(runs: FinishedRun[]): string {
  const summaries = runs.map(({ summary }) => summary);
  const [first] = summaries;
  const last = summaries.at(-1);
  if (!first || !last) return 'No complete run yet.';

  const cost = (values: (number | null)[]) =>
    values.some((value) => value === null)
      ? 'unknown'
      : money(sum(values.map((value) => value ?? 0)) / values.length);
  const summaryRow = (
    name: string,
    pick: (values: number[], show: (n: number) => string) => string,
  ) => [name, ...COLUMNS.map(([, value, show]) => pick(summaries.map(value), show))];
  const range = (values: number[], show: (n: number) => string) => {
    const [low, high] = [show(Math.min(...values)), show(Math.max(...values))];
    return low === high ? low : `${low} to ${high}`;
  };
  const costs = summaries.map((s) => s.cost_usd);
  const days = [...new Set([first.started, last.date].map((date) => date.slice(0, 10)))];
  return [
    `All ${first.intents} sample requests, ${runs.length === 1 ? 'one run' : `${runs.length} runs`}, on \`${last.model}\` with prompt version ${last.prompt_version}, ${days.join(' to ')}:`,
    '',
    row(['Run', ...COLUMNS.map(([title]) => title), 'Cost']),
    row(['---', ...COLUMNS.map(() => '---'), '---']),
    ...summaries.map((s, i) =>
      row([i + 1, ...COLUMNS.map(([, value, show]) => show(value(s))), cost([s.cost_usd])]),
    ),
    ...(runs.length > 1
      ? [
          row([
            ...summaryRow('**Mean**', (values, show) => show(sum(values) / values.length)),
            cost(costs),
          ]),
          row([...summaryRow('**Range**', range), '']),
        ]
      : []),
    '',
    'The runs used the free tier, so they cost nothing. The table shows what one run costs on the paid tier. Waiting for the free quota is not counted in the reply times.',
    '',
    failures(runs),
  ].join('\n');
}

const START = '<!-- eval-report:start -->';
const END = '<!-- eval-report:end -->';

/** Puts the report between the two markers, and formats it like the rest of the file. */
export async function writeReport(file: string, report: string): Promise<void> {
  const text = readFileSync(file, 'utf8');
  const [before, rest] = text.split(START);
  const after = rest?.split(END)[1];
  if (before === undefined || after === undefined) {
    throw new Error(`${file} needs the lines ${START} and ${END}`);
  }
  const updated = `${before}${START}\n\n${report}\n\n${END}${after}`;
  const options = await resolveConfig(file);
  writeFileSync(file, await format(updated, { ...options, parser: 'markdown' }));
}
