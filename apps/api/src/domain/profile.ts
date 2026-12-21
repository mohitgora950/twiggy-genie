import { z } from 'zod';
import { ALLERGENS, CITIES } from '../dataset/schema.js';
import { parseAllergen, type Allergen } from './allergens.js';
import { CITY_CENTRES, parseCity, type City } from './cities.js';

export const DIETS = ['veg', 'eggetarian', 'jain', 'nonveg'] as const;

const city = z.string().transform((value, ctx): City => {
  const parsed = parseCity(value);
  if (parsed) return parsed;
  ctx.addIssue({ code: 'custom', message: `City must be one of: ${CITIES.join(', ')}` });
  return z.NEVER;
});

/** An unknown allergen is an error: ignoring it would silently leave the user unprotected. */
const allergens = z.array(z.string()).transform((values, ctx): Allergen[] => {
  const found = new Set<Allergen>();
  for (const value of values) {
    const parsed = parseAllergen(value);
    if (!parsed) {
      const message = `Unknown allergen "${value}". Use any of: ${ALLERGENS.join(', ')}`;
      ctx.addIssue({ code: 'custom', message });
    }
    parsed?.forEach((allergen) => found.add(allergen));
  }
  return [...found];
});

const diet = z.enum(DIETS);
const budget = z.number().int().positive().max(1_000_000).nullable();
const name = z.string().trim().min(1).max(100);
const location = {
  address_text: z.string().trim().min(1).max(300).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
};

function hasCompleteCoordinates(value: { lat?: number; lng?: number }): boolean {
  return (value.lat === undefined) === (value.lng === undefined);
}
const coordinatesError = { message: 'Send lat and lng together', path: ['lat'] };

export const signupSchema = z
  .object({
    email: z.string().trim().toLowerCase().email().max(254),
    password: z.string().min(8).max(128),
    name,
    diet,
    allergens: allergens.default([]),
    default_budget: budget.default(null),
    city,
    ...location,
  })
  .strict()
  .refine(hasCompleteCoordinates, coordinatesError);

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase(),
  password: z.string().max(128),
});

export const profilePatchSchema = z
  .object({ name, diet, allergens, default_budget: budget, city })
  .partial()
  .extend(location)
  .strict()
  .refine(hasCompleteCoordinates, coordinatesError)
  .refine((value) => Object.keys(value).length > 0, 'Send at least one field to change');

/** The contract for POST /api/eval/token. Extra keys are ignored. */
export const evalProfileSchema = z.object({
  diet,
  allergens: allergens.default([]),
  city,
  budget: budget.optional(),
});

export type ProfilePatch = z.infer<typeof profilePatchSchema>;

export interface Location {
  city: City;
  addressText: string;
  lat: number;
  lng: number;
}

interface LocationInput {
  address_text?: string;
  lat?: number;
  lng?: number;
}

function coordinates(input: LocationInput): { lat: number; lng: number } | undefined {
  return input.lat !== undefined && input.lng !== undefined
    ? { lat: input.lat, lng: input.lng }
    : undefined;
}

export function newLocation(cityName: City, input: LocationInput = {}): Location {
  return {
    city: cityName,
    addressText: input.address_text ?? `${cityName} city centre`,
    ...(coordinates(input) ?? CITY_CENTRES[cityName]),
  };
}

/** Old coordinates never stay attached to a new address or city. */
export function changeLocation(current: Location, patch: ProfilePatch): Location {
  if (patch.city !== undefined && patch.city !== current.city) {
    return newLocation(patch.city, patch);
  }
  if (patch.address_text !== undefined) return newLocation(current.city, patch);
  return { ...current, ...coordinates(patch) };
}
