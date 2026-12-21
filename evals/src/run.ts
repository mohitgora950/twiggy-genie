import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import type { LanguageModelV3 } from '@ai-sdk/provider';
import { readConfig } from '../../apps/web/lib/config';
import { DAILY_QUOTA, geminiModels, withRetry } from '../../apps/web/lib/model';
import { PROMPT_VERSION } from '../../apps/web/lib/prompt';
import { runChats } from './chats';
import { judge } from './checks';
import { runIntent } from './conversation';
import { loadIntents, SMALL_SET } from './intents';
import { startApi } from './stack';

const HELP = `Runs sample intents through Genie and checks the result.
  pnpm eval                 ten intents
  pnpm eval --all           all 40
  pnpm eval --ids 1,5,9     only these
  pnpm eval --chats         the three scripted conversations instead
  pnpm eval --rpm 15        model requests per minute (default 14)
  pnpm eval --verbose       print every message`;

const { values: args } = parseArgs({
  // pnpm passes a "--" along.
  args: process.argv.slice(2).filter((arg) => arg !== '--'),
  options: {
    all: { type: 'boolean', default: false },
    chats: { type: 'boolean', default: false },
    ids: { type: 'string' },
    rpm: { type: 'string', default: '14' },
    verbose: { type: 'boolean', default: false },
    help: { type: 'boolean', default: false },
  },
});
if (args.help) {
  console.log(HELP);
  process.exit(0);
}

const config = readConfig();
// One fixed model, so the numbers mean something. The web app may fall back to others.
const [gemini] = geminiModels(config.GOOGLE_GENERATIVE_AI_API_KEY, config.LLM_MODEL);
if (!gemini) throw new Error('LLM_MODEL is empty');

let waited = 0;
async function sleep(ms: number): Promise<void> {
  waited += ms;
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
const retries: Record<string, number> = {};
const retry = {
  maxWaitMs: 180_000,
  silenceMs: 15_000,
  sleep,
  onFailure(_model: string, reason: string) {
    retries[reason] = (retries[reason] ?? 0) + 1;
    if (args.verbose) console.log(`     RETRY ${reason}`);
  },
};
if (args.chats) {
  const failures = await runChats(api.url, withRetry([limited(gemini, Number(args.rpm))], retry));
  console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} checks failed.`);
  if (retries[DAILY_QUOTA]) console.log(`Not a fair run: ${DAILY_QUOTA}.`);
  await api.close();
  process.exit(failures === 0 ? 0 : 1);
}

console.log(`${intents.length} intents, ${gemini.modelId}, prompt v${PROMPT_VERSION}\n`);
const results = [];
for (const intent of intents) {
  const model = withRetry([limited(gemini, Number(args.rpm))], retry);
  const trace = await runIntent({ apiUrl: api.url, model, waited: () => waited }, intent);
  if (retries[DAILY_QUOTA]) {
    // That says nothing about Genie, so it must not end up in the results.
    console.log(`\nStopped at intent ${intent.id}: ${DAILY_QUOTA}. No results were saved.`);
    await api.close();
    process.exit(1);
  }
  const verdict = judge(intent, trace);
  results.push({ intent, verdict, trace });

  const calls = trace.turns.flatMap((turn) => turn.calls.map((call) => call.name));
  console.log(
    `${verdict.success ? 'PASS' : 'FAIL'} ${String(intent.id).padStart(2)} ${intent.profile.city}: ${intent.text}`,
  );
  if (!verdict.success) {
    console.log(`     failed: ${[...verdict.failed, ...verdict.violations].join('; ')}`);
  }
  if (args.verbose || !verdict.success) {
    for (const turn of trace.turns) {
      console.log(`     USER  ${turn.user}`);
      for (const { name, input, output } of turn.calls) {
        const result = JSON.stringify(output)?.slice(0, 160);
        console.log(`     TOOL  ${name} ${JSON.stringify(input)} -> ${result}`);
      }
      console.log(`     GENIE ${turn.reply.replaceAll('\n', ' ')}`);
    }
  } else {
    console.log(`     ${calls.join(' > ') || 'no tools'}`);
  }
}
await api.close();

const turns = results.flatMap(({ trace }) => trace.turns);
const times = turns.map((turn) => turn.ms).sort((a, b) => a - b);
const percentile = (p: number) => times[Math.min(times.length - 1, Math.floor(times.length * p))];
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const summary = {
  date: new Date().toISOString(),
  model: gemini.modelId,
  prompt_version: PROMPT_VERSION,
  intents: results.length,
  success: results.filter(({ verdict }) => verdict.success).length,
  violations: sum(results.map(({ verdict }) => verdict.violations.length)),
  average_tool_calls: Number(
    (sum(turns.map((turn) => turn.calls.length)) / results.length).toFixed(1),
  ),
  latency_p50_ms: percentile(0.5),
  latency_p95_ms: percentile(0.95),
  llm_calls: sum(turns.map((turn) => turn.llmCalls)),
  input_tokens: sum(turns.map((turn) => turn.inputTokens)),
  output_tokens: sum(turns.map((turn) => turn.outputTokens)),
  waited_for_quota_ms: Math.round(waited),
  retries,
};
console.log('\n', summary);

const folder = new URL('../results/', import.meta.url);
mkdirSync(folder, { recursive: true });
const name = summary.date.replace(/[:.]/g, '-');
writeFileSync(new URL(`${name}.json`, folder), JSON.stringify({ summary, results }, null, 2));
