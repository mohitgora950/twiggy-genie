import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { connect } from './db/client.js';
import { logError } from './http/errors.js';

const config = loadConfig();
const { db } = connect(config.DATABASE_URL);

// Every expected failure is handled where it happens. This is the last resort: log
// and keep serving, because one failed background task must not stop the API.
process.on('unhandledRejection', (reason) => logError(reason));

createApp(db).listen(config.PORT, (error) => {
  if (error) throw error;
  console.log(`Twiggy API listening on http://localhost:${config.PORT}`);
});
