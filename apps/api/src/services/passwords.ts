import { hash, verify } from '@node-rs/argon2';

/** Argon2id with the library defaults. */
export function hashPassword(password: string): Promise<string> {
  return hash(password);
}

let placeholder: Promise<string> | undefined;

/**
 * An unknown email still costs one hash check, so response time does not reveal
 * which emails have an account.
 */
export async function checkPassword(
  password: string,
  passwordHash: string | null | undefined,
): Promise<boolean> {
  placeholder ??= hash('placeholder');
  const matches = await verify(passwordHash ?? (await placeholder), password);
  return matches && Boolean(passwordHash);
}
