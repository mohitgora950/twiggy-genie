import express, { type Express } from 'express';
import { DEFAULT_CHAT_DAILY_LIMIT } from './config.js';
import type { Database } from './db/client.js';
import { notFound } from './errors.js';
import { errorHandler } from './http/errors.js';
import { accountRoutes } from './routes/accounts.js';
import { chatRoutes } from './routes/chat.js';
import { commerceRoutes } from './routes/commerce.js';
import { mcpRoutes } from './routes/mcp.js';
import type { Simulator } from './services/simulator.js';

export interface AppOptions {
  /** How many chat messages one user may send in a day. */
  chatDailyLimit?: number;
}

export function createApp(
  db: Database,
  simulator: Simulator,
  { chatDailyLimit = DEFAULT_CHAT_DAILY_LIMIT }: AppOptions = {},
): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.use('/api', accountRoutes(db), commerceRoutes(db, simulator), chatRoutes(db, chatDailyLimit));
  app.use('/mcp', mcpRoutes(db, simulator));

  app.use(() => {
    throw notFound('Route');
  });
  app.use(errorHandler);

  return app;
}
