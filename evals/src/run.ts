import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { LanguageModelV3 } from '@ai-sdk/provider';
import { readConfig } from '../../apps/web/lib/config';
import { DAILY_QUOTA, geminiModels, withRetry } from '../../apps/web/lib/model';
import { PROMPT_VERSION } from '../../apps/web/lib/prompt';
import { counted, createBudget, REQUESTS_PER_INTENT } from './budget';
import { BONUS_CHATS, CHATS, INJECTION_CHATS, runChats } from './chats';
import { loadIntents, SMALL_SET } from './intents';
import { officialRuns, renderReport, summarise, writeReport } from './report';
import { runIntents } from './runner';
import { startApi } from './stack';
import { codeVersion, openRun, type Measured, type Result } from './unfinished';

const HELP = `Runs sample intents through Genie and checks the result.
  pnpm eval                 ten intents
  pnpm eval --all           all 40
  pnpm eval --ids 1,5,9     only these
  pnpm eval --chats         the three scripted conversations instead
  pnpm eval --bonus         conversations in Hinglish and Hindi, and the usual order
  pnpm eval --injection     orders from the restaurants with hidden instructions
  pnpm eval --report        put all complete runs of the newest version into the README
  pnpm eval --fresh         start over instead of finishing an earlier run
  pnpm eval --max-requests 200  stop before this many model requests in this sitting
  pnpm eval --intents 20    run at most this many intents in this sitting
  pnpm eval --rpm 15        model requests per minute (default 14)
  pnpm eval --verbose       print every message

A run is saved after every intent. If it stops, the same command finishes it. An intent
starts only if ${REQUESTS_PER_INTENT} requests are left, and one that would need more is not counted.`;

const { values: args } = parseArgs({
  // pnpm passes a "--" along.
  args: process.argv.slice(2).filter((arg) => arg !== '--'),
  options: {
    all: { type: 'boolean', default: false },
    chats: { type: 'boolean', default: false },
    bonus: { type: 'boolean', default: false },
    injection: { type: 'boolean', default: false },
    'max-requests': { type: 'string' },
    intents: { type: 'string' },
    ids: { type: 'string' },
    report: { type: 'boolean', default: false },
    fresh: { type: 'boolean', default: false },
    rpm: { type: 'string', default: '14' },
    verbose: { type: 'boolean', default: false },
    help: { type: 'boolean', default: false },
  },
});
if (args.help) {
  console.log(HELP);
  process.exit(0);
}

const folder = fileURLToPath(new URL('../results/', import.meta.url));
if (args.report) {
  mkdirSync(folder, { recursive: true });
  const report = renderReport(officialRuns(folder));
  await writeReport(fileURLToPath(new URL('../../README.md', import.meta.url)), report);
  console.log(report);
  process.exit(0);
}

const config = readConfig();
// One fixed model, so the numbers mean something. The web app may fall back to others.
const [gemini] = geminiModels(config.GOOGLE_GENERATIVE_AI_API_KEY, config.LLM_MODEL);
if (!gemini) throw new Error('LLM_MODEL is empty');

function readLimit(name: string, value: string | undefined): number {
  if (value === undefined) return Infinity;
  const limit = Number(value);
  if (Number.isInteger(limit) && limit > 0) return limit;
  console.error(`--${name} must be a whole number above 0`);
  process.exit(1);
}
const budget = createBudget(readLimit('max-requests', args['max-requests']));
const maxIntents = readLimit('intents', args.intents);
const used = () => `Model requests in this sitting: ${budget.used()}.`;

const meter: Measured = { waitedMs: 0, retries: {} };
async function sleep(ms: number): Promise<void> {
  meter.waitedMs += ms;
  await new Promise((done) => setTimeout(done, ms));
}

/** Spaces out requests to stay under the free limit. */
function limited(model: LanguageModelV3, perMinute: number): LanguageModelV3 {
  let next = 0;
  return {
    ...model,
    specificationVersion: 'v3',
    provider: model.provider,
    modelId: model.modelId,
    supportedUrls: model.supportedUrls,
    doGenerate: (options) => model.doGenerate(options),
    async doStream(options) {
      const wait = Math.max(0, next - Date.now());
      next = Date.now() + wait + 60_000 / perMinute;
      if (wait > 0) await sleep(wait);
      return model.doStream(options);
    },
  };
}

const wanted = args.ids?.split(',').map(Number) ?? (args.all ? undefined : SMALL_SET);
const intents = loadIntents().filter(({ id }) => !wanted || wanted.includes(id));

const api = await startApi();
const createModel = () =>
  withRetry([counted(limited(gemini, Number(args.rpm)), budget)], {
    maxWaitMs: 180_000,
    silenceMs: 15_000,
    sleep,
    onFailure(_model, reason) {
      meter.retries[reason] = (meter.retries[reason] ?? 0) + 1;
      if (args.verbose) console.log(`     RETRY ${reason}`);
    },
  });
if (args.chats || args.bonus || args.injection) {
  const chats = args.bonus ? BONUS_CHATS : args.injection ? INJECTION_CHATS : CHATS;
  const failures = await runChats(api.url, createModel(), chats);
  console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} checks failed.`);
  if (meter.retries[DAILY_QUOTA]) console.log(`Not a fair run: ${DAILY_QUOTA}.`);
  if (budget.refused()) console.log('Not a fair run: the --max-requests limit was reached.');
  console.log(used());
  await api.close();
  process.exit(failures === 0 ? 0 : 1);
}

function openOrExit(model: string) {
  try {
    const ids = intents.map(({ id }) => id);
    return openRun({ folder, model, ids, code: codeVersion(), fresh: args.fresh });
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

function printResult({ intent, verdict, trace }: Result): void {
  const mark = verdict.success ? 'PASS' : 'FAIL';
  console.log(`${mark} ${String(intent.id).padStart(2)} ${intent.profile.city}: ${intent.text}`);
  if (!verdict.success) {
    console.log(`     failed: ${[...verdict.failed, ...verdict.violations].join('; ')}`);
  }
  if (verdict.success && !args.verbose) {
    const calls = trace.turns.flatMap((turn) => turn.calls.map((call) => call.name));
    console.log(`     ${calls.join(' > ') || 'no tools'}`);
    return;
  }
  for (const turn of trace.turns) {
    console.log(`     USER  ${turn.user}`);
    for (const { name, input, output } of turn.calls) {
      const result = JSON.stringify(output)?.slice(0, 160);
      console.log(`     TOOL  ${name} ${JSON.stringify(input)} -> ${result}`);
    }
    console.log(`     GENIE ${turn.reply.replaceAll('\n', ' ')}`);
  }
}

const unfinished = openOrExit(gemini.modelId);
const { run } = unfinished;
console.log(`${intents.length} intents, ${gemini.modelId}, prompt v${PROMPT_VERSION}`);
if (unfinished.resumed) {
  console.log(`Finishing the run from ${run.started}: ${run.results.length} intents are done.`);
}
console.log();
const stopped = await runIntents({
  apiUrl: api.url,
  createModel,
  meter,
  unfinished,
  intents,
  onResult: printResult,
  budget,
  maxIntents,
});
await api.close();
console.log(`\n${used()}`);
if (stopped) {
  const why = {
    'daily quota': DAILY_QUOTA,
    'request limit': `the limit of ${budget.max} model requests`,
    'intent limit': `the limit of ${maxIntents} intents`,
  }[stopped.reason];
  const when = stopped.reason === 'daily quota' ? ' after about 13:30 IST' : '';
  console.log(`Stopped before intent ${stopped.intent.id}: ${why}.`);
  console.log(
    `${run.results.length} of ${intents.length} intents are saved. To finish, run the same command${args.fresh ? ' without --fresh' : ''}${when}.`,
  );
  process.exit(stopped.reason === 'daily quota' ? 1 : 0);
}

const summary = summarise(run, gemini.modelId, PROMPT_VERSION);
console.log('\n', summary);
mkdirSync(folder, { recursive: true });
const name = summary.date.replace(/[:.]/g, '-');
writeFileSync(
  join(folder, `${name}.json`),
  JSON.stringify({ summary, results: run.results }, null, 2),
);
unfinished.finish();
console.log(
  `Saved as evals/results/${name}.json. Commit it with: git add -f evals/results/${name}.json`,
);
