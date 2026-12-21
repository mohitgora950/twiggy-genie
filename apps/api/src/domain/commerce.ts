import { z } from 'zod';
import { addressText, allergensInput, cityInput, latitude, longitude } from './profile.js';

export const MAX_QTY = 20;

const catalogueId = z
  .string()
  .trim()
  .min(1)
  .max(20)
  .transform((id) => id.toUpperCase());
const searchText = z.string().trim().max(200);
const maxPrice = z.number().positive().max(1_000_000);
const spice = z.number().int().min(0).max(5);

export const SORTS = ['rating', 'price', 'eta'] as const;

const dishFilters = {
  query: searchText.optional(),
  veg_only: z.boolean().optional(),
  /** The most the user will pay in total, with delivery and tax. */
  max_price: maxPrice.optional(),
  spice_min: spice.optional(),
  spice_max: spice.optional(),
  extra_allergens: allergensInput.optional(),
};

function hasValidSpiceRange(value: { spice_min?: number; spice_max?: number }): boolean {
  return (value.spice_min ?? 0) <= (value.spice_max ?? 5);
}
const spiceRangeError = { message: 'spice_min is above spice_max', path: ['spice_min'] };

export const searchSchema = z
  .object({
    ...dishFilters,
    city: cityInput.optional(),
    cuisine: searchText.optional(),
    min_rating: z.number().min(0).max(5).optional(),
    max_eta: z.number().positive().max(1000).optional(),
    open_now: z.boolean().default(false),
    sort: z.enum(SORTS).default('rating'),
    limit: z.number().int().min(1).max(50).default(10),
  })
  .strict()
  .refine(hasValidSpiceRange, spiceRangeError);

export const menuFiltersSchema = z
  .object({ ...dishFilters, safe_only: z.boolean().default(false) })
  .strict()
  .refine(hasValidSpiceRange, spiceRangeError);

export const addItemSchema = z
  .object({
    dish_id: catalogueId,
    qty: z.number().int().min(1).max(MAX_QTY).default(1),
    extra_allergens: allergensInput.optional(),
    replace_cart: z.boolean().default(false),
  })
  .strict();

/** Zero removes the dish. */
export const setQtySchema = z.object({ qty: z.number().int().min(0).max(MAX_QTY) }).strict();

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
    confirmation_id: z.string().trim().min(1).max(100),
    acknowledge_high_value: z.boolean().default(false),
  })
  .strict();

export const catalogueIdSchema = catalogueId;

export type SearchInput = z.infer<typeof searchSchema>;
export type MenuFilters = z.infer<typeof menuFiltersSchema>;
export type AddItemInput = z.infer<typeof addItemSchema>;
export type PreviewInput = z.infer<typeof previewSchema>;
export type PlaceInput = z.infer<typeof placeSchema>;
