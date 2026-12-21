import { createApp } from './app.js';

const port = Number(process.env.PORT ?? 4000);

createApp().listen(port, (error) => {
  if (error) throw error;
  console.log(`Twiggy API listening on http://localhost:${port}`);
});
