import type { Language } from './language';
import { PHRASES } from './phrases';
import type { Order, Preview, SearchResult } from './types';

const rupees = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;

function dishes(items: Preview['items']): string {
  return items.map(({ quantity, name }) => `${quantity} × ${name}`).join(', ');
}

/** The whole preview in words, for when the model could not write it. */
export function describePreview(
  preview: Preview,
  budget: number | null,
  language: Language = 'english',
): string {
  const facts = PHRASES[language].preview(preview.restaurant?.name ?? '', dishes(preview.items));
  return [facts, ...missingFromReply(facts, preview, budget, language)].join('\n\n');
}

export function describeOrder(order: Order, language: Language = 'english'): string {
  const { restaurant, items, total, eta_minutes } = order;
  return PHRASES[language].placed(restaurant.name, dishes(items), rupees(total), eta_minutes);
}

/** Above ₹2,000 the user is asked twice, and the second question must name the amount. */
export function missingSecondQuestion(
  reply: string,
  total: number,
  language: Language = 'english',
): string[] {
  const asks = /\?|\bconfirm/i.test(reply);
  const complete = asks && reply.replaceAll(',', '').includes(String(total));
  return complete ? [] : [PHRASES[language].highAmount(rupees(total))];
}

/** "We have nothing like that" is a dead end, so real dishes that are safe must come with it. */
export function missingAlternatives(
  reply: string,
  search: SearchResult,
  language: Language = 'english',
): string[] {
  const dishes = search.alternatives?.dishes.slice(0, 3) ?? [];
  if (search.total_matches > 0 || dishes.length === 0) return [];
  const text = reply.toLowerCase();
  // "Masala Dosa" is a good enough name for "Masala Dosa (Large)".
  const named = (search.alternatives?.dishes ?? []).some(({ name }) =>
    text.includes(name.replace(/\s*\(.*\)$/, '').toLowerCase()),
  );
  if (named) return [];
  const say = PHRASES[language];
  const offers = dishes.map(({ name, restaurant_name, price }) =>
    say.offer(name, restaurant_name, rupees(price)),
  );
  const start = reply.trim() ? '' : `${say.nothingFits} `;
  return [start + say.safeDishes(offers.join(', '))];
}

/**
 * What the user must know before saying yes, but the reply left out. The prompt asks for
 * all of this too. This check makes sure of it, whatever the model wrote.
 */
export function missingFromReply(
  reply: string,
  preview: Preview,
  budget: number | null,
  language: Language = 'english',
): string[] {
  const say = PHRASES[language];
  const text = reply.toLowerCase().replaceAll(',', '');
  const missing: string[] = [];
  if (!text.includes(String(preview.total))) {
    missing.push(
      say.total(
        rupees(preview.total),
        rupees(preview.food_total),
        rupees(preview.delivery_fee),
        rupees(preview.tax),
      ),
    );
  }
  if (!text.includes(preview.address.text.toLowerCase().replaceAll(',', ''))) {
    missing.push(say.address(preview.address.text, preview.eta_minutes));
  }
  if (preview.budget_exceeded && budget !== null && !/budget|बजट/.test(text)) {
    missing.push(say.overBudget(rupees(budget)));
  }
  if (preview.restaurant?.may_be_closed_now && !/closed|\bband\b|बंद/.test(text)) {
    const { name, open_hours } = preview.restaurant;
    missing.push(say.mayBeClosed(name, open_hours));
  }
  for (const warning of preview.warnings) {
    const allergen = /does not track the allergen "(.+?)"/.exec(warning)?.[1];
    if (allergen && !text.includes(allergen.toLowerCase())) {
      missing.push(say.untracked(allergen));
    }
  }
  if (!reply.includes('?') && !/\byes\b|\bhaan\b|हाँ|हां/.test(text)) {
    missing.push(say.shallI);
  }
  return missing;
}
