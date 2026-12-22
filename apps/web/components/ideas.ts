/**
 * Ideas for the empty chat that fit the time of day in India. They name a meal, a taste or a
 * price and never a dish: no thali is sold in Bengaluru, and no idli in Delhi.
 */
export function ideasFor(now: Date): string[] {
  const hour = (now.getUTCHours() + 5.5 + now.getUTCMinutes() / 60) % 24;
  if (hour >= 5 && hour < 11) return ['A light breakfast', 'Something mild under ₹200'];
  if (hour >= 11 && hour < 16) return ['A light lunch under ₹300', 'A quick lunch for two'];
  if (hour >= 16 && hour < 19) return ['An evening snack under ₹200', 'Kuch halka khilao'];
  if (hour >= 19 && hour < 23)
    return ['A light dinner for two', 'Kuch teekha khilao, 500 ke andar'];
  return ['A late snack in 30 minutes', 'Something mild under ₹200'];
}
