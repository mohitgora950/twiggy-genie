import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import pg from 'pg';
import * as schema from './schema.js';

/** Satisfied by both node-postgres (real use) and PGlite (tests). */
export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

export const MIGRATIONS_DIR = fileURLToPath(new URL('../../drizzle', import.meta.url));

/** A sleeping Neon database wakes in a few seconds; after this we stop waiting. */
const DEFAULT_TIMEOUT_MS = 10_000;

export function connect(connectionString: string, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const pool = new pg.Pool({
    connectionString,
    connectionTimeoutMillis: timeoutMs,
    query_timeout: timeoutMs,
  });
  // Neon closes idle connections; without a listener that would crash the process.
  pool.on('error', (error) => console.error('Idle database connection failed:', error.message));
  const db = drizzle(pool, { schema });
  return {
    db,
    migrate: () => migrate(db, { migrationsFolder: MIGRATIONS_DIR }),
    close: () => pool.end(),
  };
}
