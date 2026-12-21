import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const ENV_FILE = fileURLToPath(new URL('../../../.env', import.meta.url));

/** One message takes about 2 model requests, so this is about a tenth of the free daily quota. */
export const DEFAULT_CHAT_DAILY_LIMIT = 40;

const configSchema = z.object({
  PORT: z.coerce.number().int().default(4000),
  SIM_SPEED: z.coerce.number().positive().max(10_000).default(10),
  CHAT_DAILY_LIMIT: z.coerce.number().int().positive().default(DEFAULT_CHAT_DAILY_LIMIT),
  /** Set to true on a host that puts a proxy in front, such as Render. */
  BEHIND_PROXY: z.enum(['true', 'false']).default('false'),
  /** Set by Render. */
  RENDER_GIT_COMMIT: z.string().optional(),
  DATABASE_URL: z
    .string({ required_error: 'is missing' })
    .regex(/^postgres(ql)?:\/\//, 'must start with postgresql://'),
});

export type Config = z.infer<typeof configSchema>;

/** Reads the root .env if there is one. Real environment variables win. */
export function loadConfig(): Config {
  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
  const result = configSchema.safeParse(process.env);
  if (result.success) return result.data;
  // Name the variables, never their values.
  const problems = result.error.issues.map((issue) => `${issue.path.join('.')} ${issue.message}`);
  throw new Error(`Invalid environment: ${problems.join('; ')}. See .env.example.`);
}
