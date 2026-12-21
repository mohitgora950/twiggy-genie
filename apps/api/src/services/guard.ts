import type { Database } from '../db/client.js';
import type { Allergen, ParsedAllergens } from '../domain/allergens.js';
import type { Block, Guard } from '../domain/safety.js';
import { AppError } from '../errors.js';
import { lockCart, saveAllergens, type Cart } from '../repositories/carts.js';
import type { User } from '../repositories/users.js';

const MAX_UNTRACKED = 50;

function union<T>(a: T[], b: T[]): T[] {
  return [...new Set([...a, ...b])];
}

export function guardFor(user: User, cart: Cart | undefined): Guard {
  return {
    diet: user.diet,
    allergens: union<Allergen>(user.allergens, cart?.extraAllergens ?? []),
    untracked: union(user.untrackedAllergens, cart?.untrackedAllergens ?? []),
  };
}

/** Saves allergens mentioned in chat, so one mention protects every later step. */
export async function rememberAllergens(
  db: Database,
  user: User,
  extra: ParsedAllergens | undefined,
): Promise<void> {
  if (!extra || extra.tracked.length + extra.untracked.length === 0) return;
  await db.transaction(async (tx) => {
    const cart = await lockCart(tx, user.id);
    const untracked = union(cart.untrackedAllergens, extra.untracked);
    if (untracked.length > MAX_UNTRACKED) {
      throw new AppError(400, 'INVALID_INPUT', `At most ${MAX_UNTRACKED} extra allergens`);
    }
    await saveAllergens(tx, cart.id, {
      tracked: union(cart.extraAllergens, extra.tracked),
      untracked,
    });
  });
}

/** Turns the reasons a dish is blocked into one error. An allergen matters most. */
export function blockedError(dishName: string, blocks: Block[]): AppError {
  const [first] = blocks;
  const reasons = blocks.map((block) => block.reason).join(', ');
  const message = `${dishName} cannot be ordered: ${reasons}. Suggest a safe dish instead.`;
  return new AppError(422, first?.code ?? 'ALLERGEN_BLOCKED', message);
}
