import { isWithinHours, travelMinutes, type Point } from '../domain/delivery.js';
import { priceBreakdown } from '../domain/pricing.js';
import { blocksFor, type Guard } from '../domain/safety.js';
import type { Dish, Restaurant } from '../repositories/catalog.js';
import type { User } from '../repositories/users.js';

/** Null when the restaurant is in another city, because it does not deliver to the user. */
export function travelTo(user: User, restaurant: Restaurant, address: Point = user): number | null {
  return restaurant.city === user.city ? travelMinutes(restaurant, address) : null;
}

export function restaurantView(restaurant: Restaurant, user: User, now: Date) {
  return {
    id: restaurant.id,
    name: restaurant.name,
    city: restaurant.city,
    cuisine: restaurant.cuisine,
    rating: restaurant.rating,
    price_band: restaurant.priceBand,
    is_open: restaurant.isOpen,
    open_hours: restaurant.openHours,
    /** Information only: `is_open` alone decides whether an order is possible. */
    may_be_closed_now: !isWithinHours(restaurant.openHours, now),
    can_order: restaurant.isOpen && restaurant.city === user.city,
  };
}

export function dishView(dish: Dish, guard: Guard, travel: number | null) {
  const blocks = blocksFor(guard, dish);
  return {
    id: dish.id,
    name: dish.name,
    veg_type: dish.vegType,
    jain_friendly: dish.jainFriendly,
    spice_level: dish.spiceLevel,
    allergens: dish.allergens,
    price: dish.price,
    total_if_ordered_alone: priceBreakdown(dish.price).total,
    prep_minutes: dish.prepMinutes,
    eta_minutes: travel === null ? null : dish.prepMinutes + travel,
    rating: dish.rating,
    safe_for_you: blocks.length === 0,
    blocked_reasons: blocks.map((block) => block.reason),
  };
}

export type DishView = ReturnType<typeof dishView>;

interface DishLimits {
  veg_only?: boolean;
  max_price?: number;
  max_eta?: number;
  spice_min?: number;
  spice_max?: number;
}

export function withinLimits(dish: DishView, limits: DishLimits): boolean {
  return (
    (!limits.veg_only || dish.veg_type === 'veg') &&
    dish.total_if_ordered_alone <= (limits.max_price ?? Infinity) &&
    (limits.max_eta === undefined || (dish.eta_minutes ?? Infinity) <= limits.max_eta) &&
    dish.spice_level >= (limits.spice_min ?? 0) &&
    dish.spice_level <= (limits.spice_max ?? 5)
  );
}
