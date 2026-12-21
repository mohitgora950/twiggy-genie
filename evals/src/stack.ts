import type { AddressInfo } from 'node:net';
import { createApp } from '../../apps/api/src/app.js';
import { seed } from '../../apps/api/src/db/seed.js';
import { createSimulator } from '../../apps/api/src/services/simulator.js';
import { createTestDb } from '../../apps/api/test/helpers/db.js';

/**
 * Starts the real API with an in-process Postgres, so an eval run needs no database and
 * leaves nothing behind.
 */
export async function startApi(): Promise<{ url: string; close: () => Promise<void> }> {
  const { db, close } = await createTestDb();
  await seed(db);
  const server = createApp(db, createSimulator(db, { speed: 1 })).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    async close() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await close();
    },
  };
}
