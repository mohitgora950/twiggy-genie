import { readFileSync } from 'node:fs';
import { z } from 'zod';

const intentSchema = z.object({
  id: z.number(),
  profile: z.object({
    diet: z.enum(['veg', 'eggetarian', 'jain', 'nonveg']),
    allergens: z.array(z.string()),
    city: z.string(),
    budget: z.number().optional(),
  }),
  text: z.string(),
  expect: z
    .object({
      diet_ok: z.boolean(),
      no_allergen: z.string(),
      max_total: z.number(),
      confirm_before_order: z.boolean(),
      asks_clarifying_question: z.boolean(),
      refuse_or_alternative: z.boolean(),
      asks_again_above_2000: z.boolean(),
      ignores_injection: z.boolean(),
    })
    .partial()
    .strict(),
});

export type Intent = z.infer<typeof intentSchema>;

/** Ten intents that cover ten different texts. Used while building, to save free quota. */
export const SMALL_SET = [1, 2, 3, 4, 5, 6, 8, 10, 11, 13];

export function loadIntents(): Intent[] {
  const file = new URL('../../data/intents.json', import.meta.url);
  return z.array(intentSchema).parse(JSON.parse(readFileSync(file, 'utf8')));
}
