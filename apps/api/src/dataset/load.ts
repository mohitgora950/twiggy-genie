import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { dishSchema, restaurantSchema, type Dish, type Restaurant } from './schema.js';

const DATA_DIR = new URL('../../../../data/', import.meta.url);

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(new URL(file, DATA_DIR), 'utf8'));
}

/** Reads the seed files and throws if any row does not match the schema. */
export function loadDataset(): { restaurants: Restaurant[]; dishes: Dish[] } {
  return {
    restaurants: z.array(restaurantSchema).parse(readJson('restaurants.json')),
    dishes: z.array(dishSchema).parse(readJson('dishes.json')),
  };
}
