import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { Database } from '../db/client.js';
import {
  changeLocation,
  newLocation,
  type evalProfileSchema,
  type loginSchema,
  type ProfilePatch,
  type signupSchema,
} from '../domain/profile.js';
import { AppError, notFound } from '../errors.js';
import { createToken } from '../repositories/tokens.js';
import { findUserByEmail, insertUser, updateUser, type User } from '../repositories/users.js';
import { checkPassword, hashPassword } from './passwords.js';

const HOUR_MS = 60 * 60 * 1000;
const WEB_TOKEN_LIFETIME_MS = 7 * 24 * HOUR_MS;
const EVAL_TOKEN_LIFETIME_MS = 24 * HOUR_MS;

interface Session {
  token: string;
  user: User;
}

export async function signUp(db: Database, input: z.infer<typeof signupSchema>): Promise<Session> {
  const user = await insertUser(db, {
    email: input.email,
    passwordHash: await hashPassword(input.password),
    name: input.name,
    diet: input.diet,
    allergens: input.allergens.tracked,
    untrackedAllergens: input.allergens.untracked,
    defaultBudget: input.default_budget,
    ...newLocation(input.city, input),
  });
  if (!user) throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists');
  return { user, token: await createToken(db, user.id, 'web', WEB_TOKEN_LIFETIME_MS) };
}

export async function logIn(db: Database, input: z.infer<typeof loginSchema>): Promise<Session> {
  const user = await findUserByEmail(db, input.email);
  const matches = await checkPassword(input.password, user?.passwordHash);
  if (!user || !matches) {
    throw new AppError(401, 'BAD_CREDENTIALS', 'Email or password is incorrect');
  }
  return { user, token: await createToken(db, user.id, 'web', WEB_TOKEN_LIFETIME_MS) };
}

/** Creates a fresh user for the automated tests and returns their MCP token. */
export async function createEvalToken(
  db: Database,
  input: z.infer<typeof evalProfileSchema>,
): Promise<string> {
  const user = await insertUser(db, {
    email: `eval+${randomUUID()}@twiggy.test`,
    name: 'Eval User',
    diet: input.diet,
    allergens: input.allergens.tracked,
    untrackedAllergens: input.allergens.untracked,
    defaultBudget: input.budget ?? null,
    ...newLocation(input.city),
  });
  if (!user) throw new Error('Eval user email was not unique');
  return createToken(db, user.id, 'mcp', EVAL_TOKEN_LIFETIME_MS);
}

export async function updateProfile(db: Database, user: User, patch: ProfilePatch): Promise<User> {
  const updated = await updateUser(db, user.id, {
    name: patch.name,
    diet: patch.diet,
    allergens: patch.allergens?.tracked,
    untrackedAllergens: patch.allergens?.untracked,
    defaultBudget: patch.default_budget,
    ...changeLocation(
      { city: user.city, addressText: user.addressText, lat: user.lat, lng: user.lng },
      patch,
    ),
  });
  if (!updated) throw notFound('User');
  return updated;
}

/** The profile as the API returns it, without the password hash. */
export function toProfile(user: User) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    diet: user.diet,
    allergens: user.allergens,
    untracked_allergens: user.untrackedAllergens,
    default_budget: user.defaultBudget,
    city: user.city,
    address_text: user.addressText,
    lat: user.lat,
    lng: user.lng,
  };
}
