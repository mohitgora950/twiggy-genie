import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // The same alias as in apps/web/tsconfig.json.
  resolve: { alias: { '@': fileURLToPath(new URL('apps/web', import.meta.url)) } },
  test: {
    include: ['apps/*/test/**/*.test.ts', 'evals/test/**/*.test.ts', 'tests/**/*.test.ts'],
    // Each database test file starts its own in-process Postgres.
    hookTimeout: 30_000,
    testTimeout: 15_000,
  },
});
