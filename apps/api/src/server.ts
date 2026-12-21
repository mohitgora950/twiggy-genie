import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { connect } from './db/client.js';
import { logError } from './http/errors.js';
import { RATE_LIMITS } from './http/rate-limit.js';
import { createSimulator } from './services/simulator.js';

const config = loadConfig();
const { db } = connect(config.DATABASE_URL);
const simulator = createSimulator(db, { speed: config.SIM_SPEED });

// Every expected failure is handled where it happens. This is the last resort: log
// and keep serving, because one failed background task must not stop the API.
process.on('unhandledRejection', (reason) => logError(reason));

createApp(db, simulator, {
  chatDailyLimit: config.CHAT_DAILY_LIMIT,
  rateLimits: RATE_LIMITS,
  behindProxy: config.BEHIND_PROXY === 'true',
  log: console.log,
  version: config.RENDER_GIT_COMMIT?.slice(0, 7),
}).listen(config.PORT, (error) => {
  if (error) throw error;
  console.log(`Twiggy API listening on http://localhost:${config.PORT}`);
  // The API starts even if the database is still waking up.
  void simulator.resume();
});
