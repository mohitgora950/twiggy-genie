import express, { type Express } from 'express';
import type { Database } from './db/client.js';
import { notFound } from './errors.js';
import { errorHandler } from './http/errors.js';
import { accountRoutes } from './routes/accounts.js';
import { commerceRoutes } from './routes/commerce.js';
import { mcpRoutes } from './routes/mcp.js';
import type { Simulator } from './services/simulator.js';

export function createApp(db: Database, simulator: Simulator): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.use('/api', accountRoutes(db), commerceRoutes(db, simulator));
  app.use('/mcp', mcpRoutes(db, simulator));

  app.use(() => {
    throw notFound('Route');
  });
  app.use(errorHandler);

  return app;
}
