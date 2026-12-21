import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { connect } from './db/client.js';

const config = loadConfig();
const { db } = connect(config.DATABASE_URL);

createApp(db).listen(config.PORT, (error) => {
  if (error) throw error;
  console.log(`Twiggy API listening on http://localhost:${config.PORT}`);
});
