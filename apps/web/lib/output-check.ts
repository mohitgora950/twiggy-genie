import type { Order, Preview } from './types';

const rupees = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;

function dishes(items: Preview['items']): string {
  return items.map(({ quantity, name }) => `${quantity} × ${name}`).join(', ');
}

/** The whole preview in words, for when the model could not write it. */
export function describePreview(preview: Preview, budget: number | null): string {
  const facts = `Your order from ${preview.restaurant?.name}: ${dishes(preview.items)}.`;
  return [facts, ...missingFromReply(facts, preview, budget)].join('\n\n');
}

export function describeOrder(order: Order): string {
  return `Your order from ${order.restaurant.name} is placed: ${dishes(order.items)}. The total is ${rupees(order.total)}, and it should arrive in about ${order.eta_minutes} minutes.`;
}

/** Above ₹2,000 the user is asked twice, and the second question must name the amount. */
export function missingSecondQuestion(reply: string, total: number): string[] {
  const complete = reply.includes('?') && reply.replaceAll(',', '').includes(String(total));
  return complete
    ? []
    : [`${rupees(total)} is a high amount. Are you sure you want to place this order?`];
}

/**
 * What the user must know before saying yes, but the reply left out. The prompt asks for
 * all of this too. This check makes sure of it, whatever the model wrote.
 */
export function missingFromReply(reply: string, preview: Preview, budget: number | null): string[] {
  const text = reply.toLowerCase().replaceAll(',', '');
  const missing: string[] = [];
  if (!text.includes(String(preview.total))) {
    missing.push(
      `The total is ${rupees(preview.total)}: food ${rupees(preview.food_total)}, delivery ${rupees(preview.delivery_fee)} and tax ${rupees(preview.tax)}.`,
    );
  }
  if (!text.includes(preview.address.text.toLowerCase().replaceAll(',', ''))) {
    const minutes = preview.eta_minutes === null ? '' : ` in about ${preview.eta_minutes} minutes`;
    missing.push(`It goes to ${preview.address.text}${minutes}.`);
  }
  if (preview.budget_exceeded && budget !== null && !/budget|बजट/.test(text)) {
    missing.push(`This is above your budget of ${rupees(budget)}.`);
  }
  if (preview.restaurant?.may_be_closed_now && !/closed|\bband\b|बंद/.test(text)) {
    const { name, open_hours } = preview.restaurant;
    missing.push(`${name} may be closed now. Its hours are ${open_hours}.`);
  }
  for (const warning of preview.warnings) {
    const allergen = /does not track the allergen "(.+?)"/.exec(warning)?.[1];
    if (allergen && !text.includes(allergen.toLowerCase())) {
      missing.push(
        `Our menus do not list ${allergen}, so I cannot check for it. Please ask the restaurant.`,
      );
    }
  }
  if (!reply.includes('?') && !/\byes\b|\bhaan\b/.test(text)) {
    missing.push('Shall I place this order?');
  }
  return missing;
}
