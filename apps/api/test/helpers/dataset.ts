import { loadDataset } from '../../src/dataset/load.js';
import type { Dish, Restaurant } from '../../src/dataset/schema.js';

const { restaurants, dishes } = loadDataset();
const byId = new Map(restaurants.map((r) => [r.id, r]));

export function restaurantOf(dish: Dish): Restaurant {
  const restaurant = byId.get(dish.restaurant_id);
  if (!restaurant) throw new Error(`No restaurant for ${dish.id}`);
  return restaurant;
}

/** The first dish in the dataset that passes the test. Open and in Bengaluru unless told otherwise. */
export function pickDish(
  test: (dish: Dish, restaurant: Restaurant) => boolean,
  { city = 'Bengaluru', open = true } = {},
): Dish {
  const found = dishes.find((dish) => {
    const restaurant = restaurantOf(dish);
    return restaurant.city === city && restaurant.is_open === open && test(dish, restaurant);
  });
  if (!found) throw new Error('No dish in the dataset fits this test');
  return found;
}

export { dishes, restaurants };
