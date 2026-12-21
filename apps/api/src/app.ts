import express, { type Express } from 'express';
import { DEFAULT_CHAT_DAILY_LIMIT } from './config.js';
import type { Database } from './db/client.js';
import { notFound } from './errors.js';
import { errorHandler } from './http/errors.js';
import type { RateLimits } from './http/rate-limit.js';
import { requestLog } from './http/request-log.js';
import { accountRoutes } from './routes/accounts.js';
import { chatRoutes } from './routes/chat.js';
import { commerceRoutes } from './routes/commerce.js';
import { mcpRoutes } from './routes/mcp.js';
import type { Simulator } from './services/simulator.js';

const NO_LIMITS: RateLimits = { evalTokens: Infinity, signups: Infinity, failedLogins: Infinity };

export interface AppOptions {
  /** How many chat messages one user may send in a day. */
  chatDailyLimit?: number;
  /** No limits without this, so tests can create as many users as they need. */
  rateLimits?: RateLimits;
  /** True when a hosting proxy sits in front and passes the caller's address on. */
  behindProxy?: boolean;
  /** Receives one line for every request. */
  log?: (line: string) => void;
  /** Shown on /health, to see which commit is live. */
  version?: string;
}

export function createApp(db: Database, simulator: Simulator, options: AppOptions = {}): Express {
  const {
    chatDailyLimit = DEFAULT_CHAT_DAILY_LIMIT,
    rateLimits = NO_LIMITS,
    behindProxy = false,
    log,
    version,
  } = options;
  const app = express();
  app.disable('x-powered-by');
  if (log) app.use(requestLog(log));
  app.use(express.json());

  // Never asks the database: the keep-alive check would stop it from ever going to sleep.
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', version });
  });
  app.use(
    '/api',
    accountRoutes(db, rateLimits, behindProxy),
    commerceRoutes(db, simulator),
    chatRoutes(db, chatDailyLimit),
  );
  app.use('/mcp', mcpRoutes(db, simulator));

  app.use(() => {
    throw notFound('Route');
  });
  app.use(errorHandler);

  return app;
}
