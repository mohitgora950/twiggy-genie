import { z } from 'zod';
import { addressText, cityInput, extraAllergensInput, latitude, longitude } from './profile.js';

export const MAX_QUANTITY = 20;

const catalogueId = z
  .string()
  .trim()
  .min(1)
  .max(20)
  .transform((id) => id.toUpperCase());
const searchText = z.string().trim().max(200);
const spice = z.number().int().min(0).max(5);

export const SORTS = ['rating', 'price', 'eta'] as const;

export const restaurantIdSchema = catalogueId.describe('Restaurant id, such as R001');
export const dishIdSchema = catalogueId.describe('Dish id, such as D0001');

const extraAllergens = extraAllergensInput
  .optional()
  .describe(
    'Allergens the user mentioned in this chat that are not in their profile, such as ["peanut"]. They are remembered for the rest of the order.',
  );

// The descriptions are part of the MCP tool schemas, so write them for a language model.
export const menuFilterFields = {
  query: searchText.optional().describe('Words from the dish name, such as "paneer"'),
  veg_only: z.boolean().optional().describe('Only vegetarian dishes, without egg'),
  max_price: z
    .number()
    .positive()
    .max(1_000_000)
    .optional()
    .describe('Most the user will pay in rupees for one dish, including delivery and tax'),
  spice_min: spice.optional().describe('0 is not spicy, 5 is very spicy. Use 3 for "spicy".'),
  spice_max: spice.optional().describe('Use 1 or 2 for "mild"'),
  extra_allergens: extraAllergens,
  safe_only: z.boolean().default(false).describe('Leave out dishes this user must not eat'),
};

export const searchFields = {
  query: searchText
    .optional()
    .describe('A restaurant name or a dish, such as "paneer biryani". Leave out price and spice.'),
  city: cityInput.optional().describe("Defaults to the user's city, the only one that delivers"),
  cuisine: searchText
    .optional()
    .describe(
      'South Indian, North Indian, Chinese, Biryani, Street Food, Healthy, Seafood or Desserts',
    ),
  veg_only: menuFilterFields.veg_only,
  max_price: menuFilterFields.max_price,
  min_rating: z.number().min(0).max(5).optional().describe('Lowest restaurant rating'),
  max_eta: z.number().positive().max(1000).optional().describe('Longest delivery time in minutes'),
  spice_min: menuFilterFields.spice_min,
  spice_max: menuFilterFields.spice_max,
  open_now: z
    .boolean()
    .default(false)
    .describe('Hide restaurants outside their usual hours. Leave false unless the user asks.'),
  sort: z.enum(SORTS).default('rating').describe('Best rating, lowest price or fastest delivery'),
  limit: z.number().int().min(1).max(50).default(10),
  extra_allergens: extraAllergens,
};

export function hasValidSpiceRange(value: { spice_min?: number; spice_max?: number }): boolean {
  return (value.spice_min ?? 0) <= (value.spice_max ?? 5);
}
export const spiceRangeError = { message: 'spice_min is above spice_max', path: ['spice_min'] };

export const searchSchema = z
  .object(searchFields)
  .strict()
  .refine(hasValidSpiceRange, spiceRangeError);

export const menuFiltersSchema = z
  .object(menuFilterFields)
  .strict()
  .refine(hasValidSpiceRange, spiceRangeError);

const quantity = z.number().int().min(0).max(MAX_QUANTITY);

export const addItemSchema = z
  .object({
    dish_id: dishIdSchema,
    quantity: quantity.default(1).describe('1 to 20. With mode "set", 0 removes the dish.'),
    mode: z
      .enum(['add', 'set'])
      .default('add')
      .describe(
        '"add" puts this many more in the cart. "set" makes this the exact quantity, for "make it two" or, with quantity 0, "remove it".',
      ),
    extra_allergens: extraAllergens,
    replace_cart: z
      .boolean()
      .default(false)
      .describe(
        'True empties a cart from another restaurant first. Only after the user agreed to that.',
      ),
  })
  .strict()
  .refine((value) => value.mode === 'set' || value.quantity > 0, {
    message: 'Must be at least 1 when adding',
    path: ['quantity'],
  });

/** Zero removes the dish. */
export const setQuantitySchema = z.object({ quantity }).strict();

export const previewSchema = z
  .object({
    address_override: z
      .object({ address_text: addressText, lat: latitude.optional(), lng: longitude.optional() })
      .strict()
      .refine((value) => (value.lat === undefined) === (value.lng === undefined), {
        message: 'Send lat and lng together',
        path: ['lat'],
      })
      .optional(),
  })
  .strict();

export const placeSchema = z
  .object({
    confirmation_id: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .describe('From the latest preview_order. It works once, for 5 minutes.'),
    acknowledge_high_value: z
      .boolean()
      .default(false)
      .describe(
        'True only after the user confirmed a total above ₹2,000 a second time. Never set it on your own.',
      ),
  })
  .strict();

/** A chat message to scan for allergens. */
export const chatTextSchema = z.object({ text: z.string().max(4000) }).strict();

export type SearchInput = z.infer<typeof searchSchema>;
export type MenuFilters = z.infer<typeof menuFiltersSchema>;
export type AddItemInput = z.infer<typeof addItemSchema>;
export type PreviewInput = z.infer<typeof previewSchema>;
export type PlaceInput = z.infer<typeof placeSchema>;
