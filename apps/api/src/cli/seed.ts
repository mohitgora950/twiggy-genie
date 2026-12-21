import { loadConfig } from '../config.js';
import { connect } from '../db/client.js';
import { seed } from '../db/seed.js';

const { db, migrate, close } = connect(loadConfig().DATABASE_URL);
try {
  await migrate();
  const counts = await seed(db);
  console.log(`Seeded ${counts.restaurants} restaurants and ${counts.dishes} dishes`);
} finally {
  await close();
}
