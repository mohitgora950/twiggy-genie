import type { Database } from '../db/client.js';
import { untrackedWarnings } from '../domain/allergens.js';
import type { SearchInput, SORTS } from '../domain/commerce.js';
import { isKind, readSearchText } from '../domain/query.js';
import { matchesAllWords, similarity, words } from '../domain/text.js';
import { findCart } from '../repositories/carts.js';
import {
  listCity,
  listRestaurantNames,
  type Dish,
  type Restaurant,
} from '../repositories/catalog.js';
import type { User } from '../repositories/users.js';
import { guardFor, rememberAllergens } from './guard.js';
import { dishView, restaurantView, travelTo, withinLimits, type DishView } from './views.js';

const TOP_MATCHES = 3;
const MAX_ALTERNATIVES = 5;
const CLOSEST_NAMES = 3;

/** One dish at one restaurant, with everything the filters need. */
interface Option {
  restaurant: Restaurant;
  dish: DishView;
}

interface Scope {
  match: 'all' | 'restaurant_name' | 'dish_or_cuisine' | 'closest_names' | 'none';
  options: Option[];
}

type Sort = (typeof SORTS)[number];

const compareDishes: Record<Sort, (a: DishView, b: DishView) => number> = {
  rating: (a, b) => b.rating - a.rating,
  price: (a, b) => a.price - b.price,
  eta: (a, b) => (a.eta_minutes ?? Infinity) - (b.eta_minutes ?? Infinity),
};

function matchesDishOrCuisine({ restaurant, dish }: Option, searched: string[]): boolean {
  return matchesAllWords(searched, `${dish.name} ${restaurant.cuisine}`);
}

/** Decides what the query means: a restaurant, a dish or cuisine, or a name we do not have. */
function findScope(options: Option[], restaurants: Restaurant[], query: string): Scope {
  // Only symbols, such as "???", ask for nothing we could find.
  if (words(query).length === 0 && query.trim()) return { match: 'none', options: [] };
  const searched = readSearchText(query).words;
  if (searched.length === 0) return { match: 'all', options };

  const named = options.filter(({ restaurant }) => matchesAllWords(searched, restaurant.name));
  if (searched.length > 1 && named.length > 0) return { match: 'restaurant_name', options: named };

  const matching = options.filter((option) => matchesDishOrCuisine(option, searched));
  if (matching.length > 0) return { match: 'dish_or_cuisine', options: matching };
  if (named.length > 0) return { match: 'restaurant_name', options: named };

  const name = searched.join(' ');
  const closest = restaurants
    .filter((restaurant) => restaurant.isOpen)
    .map((restaurant) => ({
      id: restaurant.id,
      score: similarity(name, restaurant.name.toLowerCase()),
    }))
    .filter(({ score }) => score >= 0.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, CLOSEST_NAMES)
    .map(({ id }) => id);
  return closest.length > 0
    ? { match: 'closest_names', options: options.filter((o) => closest.includes(o.restaurant.id)) }
    : { match: 'none', options: [] };
}

function groupByRestaurant(options: Option[]): Map<Restaurant, DishView[]> {
  const groups = new Map<Restaurant, DishView[]>();
  for (const { restaurant, dish } of options) {
    groups.set(restaurant, [...(groups.get(restaurant) ?? []), dish]);
  }
  return groups;
}

function fastest(dishes: DishView[]): number | null {
  const times = dishes.flatMap((dish) => dish.eta_minutes ?? []);
  return times.length > 0 ? Math.min(...times) : null;
}

/** Says honestly why nothing matched, so the agent does not have to guess. */
function explainNoResults(
  input: SearchInput,
  city: string,
  scope: Option[],
  restaurants: Restaurant[],
): string {
  const orderable = scope.filter(({ restaurant }) => restaurant.isOpen);
  if (scope.length === 0) {
    const wanted = readSearchText(input.cuisine ?? '').words;
    const cuisines = [...new Set(restaurants.filter((r) => r.isOpen).map((r) => r.cuisine))].sort();
    const isSold = cuisines.some((cuisine) => matchesAllWords(wanted, cuisine));
    // Without this list an assistant offers cuisines that the city does not have.
    const known = isSold ? '' : ` The only cuisines in ${city} are ${cuisines.join(', ')}.`;
    return `Nothing in ${city} matches this search.${known}`;
  }
  if (orderable.length === 0) return 'Every match is at a restaurant that is closed.';

  const safe = orderable.filter(({ dish }) => dish.safe_for_you);
  if (safe.length === 0) {
    const reasons = [...new Set(orderable.flatMap(({ dish }) => dish.blocked_reasons))].join(', ');
    return `All ${orderable.length} matching dishes in ${city} are unsafe for this user: ${reasons}.`;
  }
  const cheapest = Math.min(...safe.map(({ dish }) => dish.total_if_ordered_alone));
  const quickest = fastest(safe.map(({ dish }) => dish));
  const time = quickest === null ? '' : ` and the fastest takes ${quickest} minutes`;
  const hours = input.open_now ? ' Some may be outside their opening hours.' : '';
  return `${safe.length} safe dishes match, but none fit the filters. The cheapest costs ₹${cheapest} in total${time}.${hours}`;
}

/** Safe dishes from open restaurants that drop part of the request, and which part. */
function findAlternatives(input: SearchInput, all: Option[], scope: Option[]) {
  const orderable = ({ restaurant, dish }: Option) => restaurant.isOpen && dish.safe_for_you;
  const steps = [
    { reason: 'Matches the search, but not every filter', options: scope.filter(orderable) },
    {
      reason: 'Fits the filters, but is a different dish or cuisine',
      options: all.filter(
        (option) =>
          orderable(option) &&
          withinLimits(option.dish, input) &&
          option.restaurant.rating >= (input.min_rating ?? 0),
      ),
    },
    {
      reason: 'Safe for this user, but fits neither the search nor every filter',
      options: all.filter(orderable),
    },
  ];
  const step = steps.find(({ options }) => options.length > 0);
  if (!step) return null;

  // For "paneer biryani" another paneer dish is a better offer than the cheapest snack.
  const searched = readSearchText(`${input.query ?? ''} ${input.cuisine ?? ''}`).words;
  const closeness = (option: Option) =>
    searched.filter((word) => matchesDishOrCuisine(option, [word])).length;
  /** "Masala Dosa (Large)" and "Masala Dosa" are the same idea, so only one is offered. */
  const plainName = (dish: DishView) => dish.name.replace(/\s*\(.*\)$/, '');
  const seen = new Set<string>();
  const dishes = step.options
    .sort(
      (a, b) =>
        closeness(b) - closeness(a) ||
        compareDishes.price(a.dish, b.dish) ||
        compareDishes.rating(a.dish, b.dish),
    )
    .filter(({ dish }) => !seen.has(plainName(dish)) && seen.add(plainName(dish)))
    .slice(0, MAX_ALTERNATIVES)
    .map(({ restaurant, dish }) => ({
      restaurant_id: restaurant.id,
      restaurant_name: restaurant.name,
      ...dish,
    }));
  return { reason: step.reason, dishes };
}

async function describeMatch(
  db: Database,
  match: Scope['match'],
  input: SearchInput,
  city: string,
) {
  if (match !== 'closest_names') return null;
  const wanted = words(input.query ?? '').join(' ');
  const names = await listRestaurantNames(db);
  const elsewhere = names.find(({ name }) => words(name).join(' ') === wanted);
  return elsewhere
    ? `${elsewhere.name} is in ${elsewhere.city}, not in ${city}. These are the closest names in ${city}.`
    : `There is no restaurant called "${input.query}". These are the closest names in ${city}.`;
}

export async function searchRestaurants(db: Database, user: User, input: SearchInput) {
  await rememberAllergens(db, user, input.extra_allergens);
  const city = input.city ?? user.city;
  const [cart, catalogue] = await Promise.all([findCart(db, user.id), listCity(db, city)]);
  const guard = guardFor(user, cart);
  const now = new Date();

  const dishesByRestaurant = new Map<string, Dish[]>();
  for (const dish of catalogue.dishes) {
    const dishes = dishesByRestaurant.get(dish.restaurantId);
    if (dishes) dishes.push(dish);
    else dishesByRestaurant.set(dish.restaurantId, [dish]);
  }
  const cuisine = readSearchText(input.cuisine ?? '');
  const { kind } = readSearchText(input.query ?? '');
  const all: Option[] = catalogue.restaurants.flatMap((restaurant) => {
    const travel = travelTo(user, restaurant);
    const dishes = dishesByRestaurant.get(restaurant.id) ?? [];
    return dishes
      .map((dish) => ({ restaurant, dish: dishView(dish, guard, travel) }))
      .filter(({ dish }) => isKind(dish, kind) && isKind(dish, cuisine.kind));
  });

  const scope = findScope(all, catalogue.restaurants, input.query ?? '');
  const inCuisine = scope.options.filter(({ restaurant }) =>
    matchesAllWords(cuisine.words, restaurant.cuisine),
  );
  // A closed restaurant is listed only when the user asked for it by name.
  const listed = inCuisine.filter(
    ({ restaurant, dish }) =>
      (restaurant.isOpen || scope.match === 'restaurant_name') &&
      dish.safe_for_you &&
      withinLimits(dish, input),
  );

  const results = [...groupByRestaurant(listed)]
    .map(([restaurant, dishes]) => ({
      ...restaurantView(restaurant, user, now),
      eta_minutes: fastest(dishes),
      matching_dishes: dishes.length,
      top_matches: dishes.sort(compareDishes[input.sort]).slice(0, TOP_MATCHES),
    }))
    .filter(
      (restaurant) =>
        restaurant.rating >= (input.min_rating ?? 0) &&
        !(input.open_now && restaurant.may_be_closed_now),
    )
    .sort((a, b) => {
      const byOrderable = Number(b.can_order) - Number(a.can_order);
      const [bestA, bestB] = [a.top_matches[0], b.top_matches[0]];
      const bySort =
        input.sort === 'rating' || !bestA || !bestB
          ? b.rating - a.rating
          : compareDishes[input.sort](bestA, bestB);
      return byOrderable || bySort || a.id.localeCompare(b.id);
    });

  const empty = results.length === 0;
  const warnings = untrackedWarnings(guard.untracked);
  if (city !== user.city) {
    warnings.push(
      `The delivery address is in ${user.city}, so nothing can be ordered from ${city}.`,
    );
  }
  return {
    city,
    match: scope.match,
    note: empty
      ? explainNoResults(input, city, inCuisine, catalogue.restaurants)
      : await describeMatch(db, scope.match, input, city),
    total_matches: results.length,
    restaurants: results.slice(0, input.limit),
    alternatives: empty && city === user.city ? findAlternatives(input, all, inCuisine) : null,
    warnings,
  };
}
