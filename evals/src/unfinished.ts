import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Verdict } from './checks';
import type { Trace } from './conversation';
import type { Intent } from './intents';

export interface Result {
  intent: Intent;
  verdict: Verdict;
  trace: Trace;
}

/** What was measured while one intent ran. */
export interface Measured {
  waitedMs: number;
  retries: Record<string, number>;
}

export interface Run extends Measured {
  code: string;
  started: string;
  /** How many times the command was started for this run. */
  sittings: number;
  results: Result[];
}

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
/** Everything that can change a result. */
const CODE = ['apps/api/src', 'apps/api/drizzle', 'apps/web/lib', 'evals/src', 'data'];

const shortHash = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 12);

/** Changes when the API, Genie, the checks or the data change. Documents do not count. */
export function codeVersion(): string {
  const files = CODE.flatMap((folder) =>
    readdirSync(join(ROOT, folder), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name)),
  );
  return shortHash(
    files
      .sort()
      .map((file) => shortHash(readFileSync(file, 'utf8')))
      .join(),
  );
}

function read(file: string): Run | undefined {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return undefined;
  }
  try {
    return JSON.parse(text) as Run;
  } catch {
    throw new Error(`${file} cannot be read. Add --fresh to start over.`);
  }
}

/**
 * Opens a run that is saved after every intent. If the same run stopped earlier, for
 * example because the daily quota was used up, it goes on from there.
 */
export function openRun(options: {
  folder: string;
  model: string;
  ids: number[];
  code: string;
  fresh: boolean;
}) {
  const { folder, model, code, fresh } = options;
  const ids = [...options.ids].sort((a, b) => a - b);
  const file = join(folder, `unfinished-${shortHash(JSON.stringify([model, ids]))}.json`);
  if (fresh) rmSync(file, { force: true });
  const earlier = read(file);
  if (earlier && earlier.code !== code) {
    throw new Error(
      `The run from ${earlier.started} is not finished, and the code has changed since. ` +
        'One result must not mix two versions. Add --fresh to start over.',
    );
  }
  const run: Run = earlier
    ? { ...earlier, sittings: earlier.sittings + 1 }
    : {
        code,
        started: new Date().toISOString(),
        sittings: 1,
        waitedMs: 0,
        retries: {},
        results: [],
      };

  return {
    run,
    resumed: earlier !== undefined,
    remaining(intents: Intent[]): Intent[] {
      const done = new Set(run.results.map(({ intent }) => intent.id));
      return intents.filter(({ id }) => !done.has(id));
    },
    save(result: Result, { waitedMs, retries }: Measured) {
      run.results.push(result);
      run.waitedMs += waitedMs;
      for (const [reason, count] of Object.entries(retries)) {
        run.retries[reason] = (run.retries[reason] ?? 0) + count;
      }
      // Written next to it first, so stopping at a bad moment cannot damage the file.
      mkdirSync(folder, { recursive: true });
      writeFileSync(`${file}.tmp`, JSON.stringify(run));
      renameSync(`${file}.tmp`, file);
    },
    finish: () => rmSync(file, { force: true }),
  };
}
