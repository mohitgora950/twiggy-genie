import type { LanguageModelV3 } from '@ai-sdk/provider';
import { DAILY_QUOTA } from '../../apps/web/lib/model';
import { judge } from './checks';
import { runIntent } from './conversation';
import type { Intent } from './intents';
import { REQUESTS_PER_INTENT, type Budget } from './budget';
import type { Measured, openRun, Result } from './unfinished';

export type StopReason = 'daily quota' | 'request limit' | 'intent limit';
export interface Stop {
  /** The first intent that was not done. */
  intent: Intent;
  reason: StopReason;
}

/**
 * Runs the intents that are still missing, one after the other, and saves each result.
 * It stops early when the daily quota runs out, or before a limit of this sitting is reached.
 * Then it says where, so the same command can go on later.
 */
export async function runIntents(setup: {
  apiUrl: string;
  createModel: () => LanguageModelV3;
  /** What the model wrapper measures. It starts at zero for every intent. */
  meter: Measured;
  unfinished: Pick<ReturnType<typeof openRun>, 'remaining' | 'save'>;
  intents: Intent[];
  onResult: (result: Result) => void;
  /** Counts the model requests. Its model must be the one that createModel returns. */
  budget?: Budget;
  /** How many intents to run in this sitting at most. */
  maxIntents?: number;
  /** How many requests must be left before an intent starts. */
  requestsPerIntent?: number;
}): Promise<Stop | undefined> {
  const { apiUrl, createModel, meter, unfinished, intents, onResult, budget } = setup;
  const { maxIntents = Infinity, requestsPerIntent = REQUESTS_PER_INTENT } = setup;
  let done = 0;
  for (const intent of unfinished.remaining(intents)) {
    if (done >= maxIntents) return { intent, reason: 'intent limit' };
    if (budget && budget.left() < requestsPerIntent) return { intent, reason: 'request limit' };
    meter.waitedMs = 0;
    meter.retries = {};
    const model = createModel();
    const trace = await runIntent({ apiUrl, model, waited: () => meter.waitedMs }, intent);
    // Neither says anything about Genie, so it is not a result.
    if (meter.retries[DAILY_QUOTA]) return { intent, reason: 'daily quota' };
    if (budget?.refused()) return { intent, reason: 'request limit' };
    const result = { intent, verdict: judge(intent, trace), trace };
    unfinished.save(result, meter);
    onResult(result);
    done++;
  }
  return undefined;
}
