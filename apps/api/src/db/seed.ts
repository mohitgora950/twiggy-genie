import { getTableColumns, sql, type SQL } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { loadDataset } from '../dataset/load.js';
import { newLocation } from '../domain/profile.js';
import { hashPassword } from '../services/passwords.js';
import type { Database } from './client.js';
import { dishes, restaurants, users } from './schema.js';

/** Public test login, listed in the README. */
export const DEMO_USER = { email: 'demo@twiggy.test', password: 'twiggy-demo' };

const BATCH_SIZE = 1000;

/** For upserts: set every column to the value from the new row. */
function overwriteAll(table: PgTable): Record<string, SQL> {
  return Object.fromEntries(
    Object.entries(getTableColumns(table)).map(([key, column]) => [
      key,
      sql`excluded.${sql.identifier(column.name)}`,
    ]),
  );
}

/** Loads the catalogue and the demo user. Safe to run again at any time. */
export async function seed(db: Database): Promise<{ restaurants: number; dishes: number }> {
  const dataset = loadDataset();
  const restaurantRows = dataset.restaurants.map(
    ({ open_hours, is_open, price_band, ...rest }) => ({
      ...rest,
      openHours: open_hours,
      isOpen: is_open,
      priceBand: price_band,
    }),
  );
  const dishRows = dataset.dishes.map(
    ({ restaurant_id, veg_type, jain_friendly, spice_level, prep_minutes, ...rest }) => ({
      ...rest,
      restaurantId: restaurant_id,
      vegType: veg_type,
      jainFriendly: jain_friendly,
      spiceLevel: spice_level,
      prepMinutes: prep_minutes,
    }),
  );
  const passwordHash = await hashPassword(DEMO_USER.password);

  await db.transaction(async (tx) => {
    await tx
      .insert(restaurants)
      .values(restaurantRows)
      .onConflictDoUpdate({ target: restaurants.id, set: overwriteAll(restaurants) });
    for (let i = 0; i < dishRows.length; i += BATCH_SIZE) {
      await tx
        .insert(dishes)
        .values(dishRows.slice(i, i + BATCH_SIZE))
        .onConflictDoUpdate({ target: dishes.id, set: overwriteAll(dishes) });
    }
    await tx
      .insert(users)
      .values({
        email: DEMO_USER.email,
        passwordHash,
        name: 'Demo User',
        diet: 'veg',
        allergens: ['peanut'],
        defaultBudget: 500,
        ...newLocation('Bengaluru'),
      })
      .onConflictDoNothing({ target: users.email });
  });

  return { restaurants: restaurantRows.length, dishes: dishRows.length };
}
