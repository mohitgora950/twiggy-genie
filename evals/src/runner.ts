import type { LanguageModelV3 } from '@ai-sdk/provider';
import { DAILY_QUOTA } from '../../apps/web/lib/model';
import { judge } from './checks';
import { runIntent } from './conversation';
import type { Intent } from './intents';
import type { Measured, openRun, Result } from './unfinished';

/**
 * Runs the intents that are still missing, one after the other, and saves each result.
 * Returns the intent it stopped at if the daily quota ran out, so it can be run again later.
 */
export async function runIntents(setup: {
  apiUrl: string;
  createModel: () => LanguageModelV3;
  /** What the model wrapper measures. It starts at zero for every intent. */
  meter: Measured;
  unfinished: Pick<ReturnType<typeof openRun>, 'remaining' | 'save'>;
  intents: Intent[];
  onResult: (result: Result) => void;
}): Promise<Intent | undefined> {
  const { apiUrl, createModel, meter, unfinished, intents, onResult } = setup;
  for (const intent of unfinished.remaining(intents)) {
    meter.waitedMs = 0;
    meter.retries = {};
    const model = createModel();
    const trace = await runIntent({ apiUrl, model, waited: () => meter.waitedMs }, intent);
    // This says nothing about Genie, so it is not a result.
    if (meter.retries[DAILY_QUOTA]) return intent;
    const result = { intent, verdict: judge(intent, trace), trace };
    unfinished.save(result, meter);
    onResult(result);
  }
  return undefined;
}
