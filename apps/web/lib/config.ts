import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

/** An empty line in .env means "use the default". */
const emptyToDefault = (value: unknown) => (value === '' ? undefined : value);

const apiSchema = z.object({
  API_URL: z.preprocess(emptyToDefault, z.string().url().default('http://localhost:4000')),
});

const configSchema = apiSchema.extend({
  GOOGLE_GENERATIVE_AI_API_KEY: z.string({ required_error: 'is missing' }).min(1, 'is empty'),
  /** The first model is used. The others step in when it is busy. */
  LLM_MODEL: z.preprocess(
    emptyToDefault,
    z.string().default('gemini-3.5-flash-lite,gemini-3.1-flash-lite'),
  ),
});

/** Reads the root .env if there is one. Real environment variables win. */
function read<T extends z.ZodTypeAny>(schema: T): z.output<T> {
  // Scripts start in the repo root or in a package. The file is always in the root.
  const file = ['.env', '../.env', '../../.env'].map((path) => resolve(path)).find(existsSync);
  if (file) process.loadEnvFile(file);
  const result = schema.safeParse(process.env);
  if (result.success) return result.data;
  // Name the variables, never their values.
  const problems = result.error.issues.map((issue) => `${issue.path.join('.')} ${issue.message}`);
  throw new Error(`Invalid environment: ${problems.join('; ')}. See .env.example.`);
}

export const readConfig = () => read(configSchema);

/** Everything except the chat works without a model key. */
export const readApiUrl = () => read(apiSchema).API_URL;
