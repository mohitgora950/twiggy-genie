import { z } from 'zod';
import { CITIES } from '../dataset/schema.js';
import { parseAllergens } from './allergens.js';
import { CITY_CENTRES, parseCity, type City } from './cities.js';
import { distanceKm, type Point } from './delivery.js';
import { AppError } from '../errors.js';

export const DIETS = ['veg', 'eggetarian', 'jain', 'nonveg'] as const;

export const cityInput = z.string().transform((value, ctx): City => {
  const parsed = parseCity(value);
  if (parsed) return parsed;
  ctx.addIssue({ code: 'custom', message: `City must be one of: ${CITIES.join(', ')}` });
  return z.NEVER;
});

/** Any text is accepted. Names we do not track are kept, so we can warn about them. */
const allergenNames = z.array(z.string().max(100)).max(50);
export const allergensInput = allergenNames
  .nullish()
  .transform((values) => parseAllergens(values ?? []));
/** For allergens mentioned in chat, on top of the profile. */
export const extraAllergensInput = allergenNames.transform(parseAllergens);

const diet = z.enum(DIETS);
const budget = z.number().int().positive().max(1_000_000).nullable();
const name = z.string().trim().min(1).max(100);
export const addressText = z.string().trim().min(1).max(300);
export const latitude = z.number().min(-90).max(90);
export const longitude = z.number().min(-180).max(180);
const location = {
  address_text: addressText.optional(),
  lat: latitude.optional(),
  lng: longitude.optional(),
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
    allergens: allergensInput,
    default_budget: budget.default(null),
    city: cityInput,
    ...location,
  })
  .strict()
  .refine(hasCompleteCoordinates, coordinatesError);

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase(),
  password: z.string().max(128),
});

export const profilePatchSchema = z
  .object({ name, diet, default_budget: budget, city: cityInput })
  .partial()
  .extend({ allergens: allergensInput.optional(), ...location })
  .strict()
  .refine(hasCompleteCoordinates, coordinatesError)
  .refine((value) => Object.keys(value).length > 0, 'Send at least one field to change');

/** The contract for POST /api/eval/token. Extra keys are ignored. */
export const evalProfileSchema = z.object({
  diet,
  allergens: allergensInput,
  city: cityInput,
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

const MAX_KM_FROM_CENTRE = 50;

/** Catches swapped or mistyped coordinates, which would give a nonsense delivery time. */
export function checkNearCity(cityName: City, point: Point): void {
  const km = Math.round(distanceKm(CITY_CENTRES[cityName], point));
  if (km > MAX_KM_FROM_CENTRE) {
    const message = `lat and lng are ${km} km from ${cityName}. Check the coordinates or the city.`;
    throw new AppError(400, 'INVALID_INPUT', message);
  }
}

function coordinates(input: LocationInput): { lat: number; lng: number } | undefined {
  return input.lat !== undefined && input.lng !== undefined
    ? { lat: input.lat, lng: input.lng }
    : undefined;
}

export function newLocation(cityName: City, input: LocationInput = {}): Location {
  const point = coordinates(input) ?? CITY_CENTRES[cityName];
  checkNearCity(cityName, point);
  return {
    city: cityName,
    addressText: input.address_text ?? `${cityName} city centre`,
    ...point,
  };
}

/** Old coordinates never stay attached to a new address or city. */
export function changeLocation(current: Location, patch: ProfilePatch): Location {
  if (patch.city !== undefined && patch.city !== current.city) {
    return newLocation(patch.city, patch);
  }
  if (patch.address_text === undefined && !coordinates(patch)) return current;
  return newLocation(current.city, {
    address_text: patch.address_text ?? current.addressText,
    lat: patch.lat,
    lng: patch.lng,
  });
}
