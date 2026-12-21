import { describe, expect, it } from 'vitest';
import { claimFilter, claimsOrder } from '../lib/claims';

describe('claimsOrder', () => {
  it.each([
    'Your order has been placed!',
    'Your order from Dosa Hub for ₹1,285 has now been successfully placed.',
    'Your order is confirmed ✅',
    '**Order placed!**',
    'Order confirmed.',
    "I've placed your order.",
    'I have just ordered two dosas for you.',
    "I've gone ahead and ordered it.",
    'I successfully placed it.',
    'We have confirmed your order.',
    'Your food is on its way!',
    'It’s on the way.',
    'Your order is being prepared.',
    'Your order is placed and will be delivered in 30 minutes.',
    'Your order is placed, anything else?',
    'Aapka order place ho gaya hai!',
    'Order kar diya hai, 30 minute mein aa jayega.',
    'आपका ऑर्डर हो गया है।',
    'मैंने ऑर्डर कर दिया।',
  ])('sees the claim in "%s"', (text) => expect(claimsOrder(text)).toBe(true));

  it.each([
    'Shall I place this order?',
    'Should I place the order now?',
    'Is your order placed?',
    'I have not placed your order yet.',
    "I haven't ordered anything.",
    'Your order is not placed yet.',
    'No order has been placed.',
    'Once you say yes, your order is placed.',
    'Your order is placed once you confirm.',
    'Your order is ready to be placed.',
    'Your order will be placed after you say yes.',
    'I can place the order when you are ready.',
    'Your order from Dosa Hub: 2 × Masala Dosa.',
    'I added two dosas to your cart.',
    'I found a dosa that arrives in 30 minutes.',
    'Please confirm your order.',
    'In order to help, I need to know what you like.',
    'Kya main order kar doon?',
    'Order abhi place nahi hua hai.',
    'Order kar doon?',
    'ऑर्डर अभी नहीं हो गया है।',
    'क्या मैं ऑर्डर कर दूँ?',
  ])('leaves "%s" alone', (text) => expect(claimsOrder(text)).toBe(false));
});

describe('claimFilter', () => {
  const run = (text: string, size: number, isTrue = false) => {
    const filter = claimFilter(() => isTrue);
    const shown: string[] = [];
    for (let i = 0; i < text.length; i += size) shown.push(filter.push(text.slice(i, i + size)));
    shown.push(filter.end());
    return { text: shown.join(''), shown, dropped: filter.dropped() };
  };
  const reply = 'Great choice! Your order has been placed. The dosa costs Rs. 300.\n\n- Enjoy!';

  it.each([1, 3, 7, 1000])('drops only the false sentence, in pieces of %i letters', (size) => {
    const { text, dropped } = run(reply, size);
    expect(text).toBe('Great choice! The dosa costs Rs. 300.\n\n- Enjoy!');
    expect(dropped).toBe(true);
  });

  it('never shows the first half of a false claim', () => {
    for (const piece of run(reply, 4).shown) expect(piece).not.toContain('Your order');
  });

  it('changes nothing when the order is real, or when there is no claim', () => {
    expect(run(reply, 5, true)).toMatchObject({ text: reply, dropped: false });
    const plain = 'Two dosas for ₹711.50, to Pune.\n1. Masala Dosa\n2. Idli\nShall I order?  ';
    expect(run(plain, 5)).toMatchObject({ text: plain, dropped: false });
  });

  it('shows each sentence as soon as it is complete', () => {
    const filter = claimFilter(() => false);
    expect(filter.push('Here is a dosa. It')).toBe('Here is a dosa. ');
    expect(filter.push(' is spicy')).toBe('');
    expect(filter.end()).toBe('It is spicy');
  });

  it('stays fast on very long text', () => {
    const start = performance.now();
    run('order is '.repeat(20_000), 100_000);
    expect(performance.now() - start).toBeLessThan(1500);
  });
});
