import { eq, getTableColumns } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { dishes, restaurants } from '../db/schema.js';
import type { City } from '../domain/cities.js';

export type Restaurant = typeof restaurants.$inferSelect;
export type Dish = typeof dishes.$inferSelect;

export async function findRestaurant(db: Database, id: string): Promise<Restaurant | undefined> {
  const [restaurant] = await db.select().from(restaurants).where(eq(restaurants.id, id));
  return restaurant;
}

export async function findDish(
  db: Database,
  id: string,
): Promise<{ dish: Dish; restaurant: Restaurant } | undefined> {
  const [row] = await db
    .select({ dish: getTableColumns(dishes), restaurant: getTableColumns(restaurants) })
    .from(dishes)
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
    .where(eq(dishes.id, id));
  return row;
}

export async function listDishes(db: Database, restaurantId: string): Promise<Dish[]> {
  return db.select().from(dishes).where(eq(dishes.restaurantId, restaurantId)).orderBy(dishes.id);
}

/** Everything sold in a city: 20 restaurants and 500 dishes. */
export async function listCity(
  db: Database,
  city: City,
): Promise<{ restaurants: Restaurant[]; dishes: Dish[] }> {
  const [restaurantRows, dishRows] = await Promise.all([
    db.select().from(restaurants).where(eq(restaurants.city, city)).orderBy(restaurants.id),
    db
      .select(getTableColumns(dishes))
      .from(dishes)
      .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
      .where(eq(restaurants.city, city))
      .orderBy(dishes.id),
  ]);
  return { restaurants: restaurantRows, dishes: dishRows };
}

export async function listRestaurantNames(db: Database) {
  return db.select({ name: restaurants.name, city: restaurants.city }).from(restaurants);
}

export async function listDescriptions(db: Database): Promise<string[]> {
  const rows = await db.select({ description: restaurants.description }).from(restaurants);
  return rows.map((row) => row.description);
}
