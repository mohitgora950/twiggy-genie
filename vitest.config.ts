import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['apps/*/test/**/*.test.ts', 'evals/test/**/*.test.ts'],
    // Each database test file starts its own in-process Postgres.
    hookTimeout: 30_000,
    testTimeout: 15_000,
  },
});
