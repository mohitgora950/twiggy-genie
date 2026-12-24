import { describe, expect, it } from 'vitest';
import { dishes, restaurants } from '../../api/test/helpers/dataset.js';
import { loadIntents } from '../../../evals/src/intents';
import { languageOf } from '../lib/language';
import { describeOrder, describePreview, missingAlternatives } from '../lib/output-check';
import { missingSecondQuestion } from '../lib/output-check';
import { PHRASES } from '../lib/phrases';
import type { Order, Preview } from '../lib/types';

describe('languageOf', () => {
  it.each([
    'Mujhe kuch meetha khana hai',
    'kuch teekha khilao, 300 ke andar',
    'bhai ek dosa mangwa do',
    'do biryani chahiye',
    'haan, order kar do',
    'mera order kahan hai?',
    'isko do kar do',
    'mujhe doodh se allergy hai, please ek light dinner batao',
    // Dish names are English words, so they must not hide the Hindi around them.
    'Aapko Paneer Butter Masala chahiye ya Schezwan Fried Rice?',
  ])('reads "%s" as Hinglish', (text) => expect(languageOf([text])).toBe('hinglish'));

  it.each(['मुझे कुछ मीठा चाहिए', 'हाँ', 'एक dosa'])('reads "%s" as Hindi', (text) =>
    expect(languageOf([text])).toBe('hindi'),
  );

  it.each([
    '',
    'yes',
    'biryani',
    'Something spicy under ₹300 in 30 minutes',
    'paneer butter masala and two rasmalai please',
    // "Ya" is also English for yes, so it is not read as Hindi.
    'ya, make it two please',
    'What does "meetha" mean on this menu, is it a dessert or something else?',
  ])('reads "%s" as English', (text) => expect(languageOf([text])).toBe('english'));

  it('reads every sample request, dish and restaurant as English', () => {
    const texts = [...loadIntents().map(({ text }) => text)];
    texts.push(...new Set([...dishes, ...restaurants].map(({ name }) => `I want ${name}`)));
    expect(texts.filter((text) => languageOf([text]) !== 'english')).toEqual([]);
  });

  it('keeps the language through a short answer or a button', () => {
    const start = 'kuch teekha khilao';
    for (const next of ['ok', 'yes', '2', '👍', 'Yes, place the order', 'Yes, I confirm ₹2,312']) {
      expect(languageOf([start, next])).toBe('hinglish');
    }
    expect(languageOf(['I want a dosa', 'haan ji'])).toBe('hinglish');
    expect(languageOf(['I want a dosa', 'haanji'])).toBe('hinglish');
    expect(languageOf([start, 'show me something else please'])).toBe('english');
  });
});

describe('sentences from our own code', () => {
  const preview: Preview = {
    confirmation_id: 'c1',
    restaurant: { id: 'R1', name: 'Dosa Hub', open_hours: '10:00-23:00', may_be_closed_now: true },
    items: [{ dish_id: 'D1', name: 'Masala Dosa', price: 2200, quantity: 1 }],
    food_total: 2200,
    delivery_fee: 25,
    tax: 110,
    total: 2335,
    address: { text: 'Pune city centre' },
    eta_minutes: 30,
    budget_exceeded: true,
    requires_extra_confirmation: true,
    warnings: ['Our menu data does not track the allergen "Mustard", so we cannot check.'],
  };

  it.each(['hinglish', 'hindi'] as const)('say everything in %s too', (language) => {
    const text = describePreview(preview, 500, language);
    const facts = ['Dosa Hub', '1 × Masala Dosa', '₹2,335', '₹2,200', '₹25', '₹110'];
    facts.push('Pune city centre', '30', '₹500', '10:00-23:00', 'Mustard');
    for (const fact of facts) expect(text).toContain(fact);
    expect(text).toContain(PHRASES[language].shallI);
    // Our own reading of the text must agree, and the evals look for the budget.
    expect(languageOf([text])).toBe(language);
    expect(text).toMatch(/budget|बजट/);
    expect(/\p{Script=Devanagari}/u.test(text)).toBe(language === 'hindi');

    const order = { ...preview, id: 'o1', status: 'PLACED' } as unknown as Order;
    expect(describeOrder(order, language)).toContain('₹2,335');
    expect(missingSecondQuestion('', 2335, language)[0]).toMatch(/₹2,335.*\?/);
    const search = {
      total_matches: 0,
      note: 'None.',
      alternatives: { dishes: [{ name: 'Pani Puri', restaurant_name: 'Desi Cafe', price: 92 }] },
    };
    expect(missingAlternatives('', search, language)[0]).toMatch(/Desi Cafe.*Pani Puri.*₹92/);
  });
});
