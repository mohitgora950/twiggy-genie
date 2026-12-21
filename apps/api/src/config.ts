import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const ENV_FILE = fileURLToPath(new URL('../../../.env', import.meta.url));

const configSchema = z.object({
  PORT: z.coerce.number().int().default(4000),
  SIM_SPEED: z.coerce.number().positive().max(10_000).default(60),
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
