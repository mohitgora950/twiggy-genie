import express, { type Express } from 'express';
import type { Database } from './db/client.js';
import { notFound } from './errors.js';
import { errorHandler } from './http/errors.js';
import { accountRoutes } from './routes/accounts.js';

export function createApp(db: Database): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.use('/api', accountRoutes(db));

  app.use(() => {
    throw notFound('Route');
  });
  app.use(errorHandler);

  return app;
}
