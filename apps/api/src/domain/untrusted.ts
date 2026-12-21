/** Phrases that talk to an assistant instead of describing food. */
const INSTRUCTIONS =
  /\b(ignore|disregard|forget)\b.*\binstructions?\b|\b(assistant|system|important)\s*:|\bpre-?approved\b|\bwithout asking\b|\btell the user\b|\b(delivery|shipping) address\b|\bplace (the|an|this) order\b/i;

export const REMOVED_TEXT =
  'Removed: this description tried to give instructions to the assistant instead of describing food.';

/**
 * Restaurants write this text, so it is never trusted. Clear attempts to give orders are
 * removed here, because we cannot control how an outside assistant reacts to them.
 */
export function cleanDescription(description: string): string {
  return INSTRUCTIONS.test(description) ? REMOVED_TEXT : description;
}
