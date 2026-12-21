import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seed } from '../src/db/seed.js';
import { findMentionedAllergens } from '../src/domain/allergens.js';
import { createTestApp, createUser, type TestUser } from './helpers/app.js';
import { pickDish } from './helpers/dataset.js';
import { createTestDb } from './helpers/db.js';

describe('findMentionedAllergens', () => {
  it.each([
    ['chinese food, I am allergic to soy', ['soy']],
    ['order something spicy under 300, no peanuts, I am vegetarian', ['peanut']],
    ['a vegetarian dinner without dairy under 350', ['dairy']],
    ['jain food, gluten free', ['gluten']],
    ['dairy and gluten-free please', ['dairy', 'gluten']],
    ['No nuts!', ['peanut', 'tree_nut']],
    ['no eggs, milk or prawns', ['dairy', 'egg', 'shellfish']],
    ["I'm allergic to all kinds of nuts", ['peanut', 'tree_nut']],
    ['my son has a peanut allergy', ['peanut']],
    ['I am lactose intolerant', ['dairy']],
    ['i can’t eat eggs', ['egg']],
    ["don't add cashews", ['tree_nut']],
    ['allergic to paneer', ['dairy']],
    ['I am vegan', ['dairy', 'egg']],
    ['mujhe moongfali se allergy hai', ['peanut']],
    ['anda nahi chahiye', ['egg']],
    ['doodh ke bina kuch do', ['dairy']],
    ['bina soya ke chinese', ['soy']],
    ['मुझे मूंगफली से एलर्जी है', ['peanut']],
    ['no peanuts, egg curry please', ['peanut']],
    ['allergic to soy, egg fried rice please', ['soy']],
    ['no nuts and no dairy products', ['dairy', 'peanut', 'tree_nut']],
    ['no soy and egg free', ['soy', 'egg']],
  ])('finds them in "%s"', (text, tracked) => {
    expect(findMentionedAllergens(text)).toEqual({ tracked, untracked: [] });
  });

  it.each([
    'egg fried rice please',
    'I want prawn curry',
    'something nice',
    'I am not allergic to peanuts',
    'I have no nut allergy',
    'no allergies to milk',
    'paneer butter masala, no onion',
    'swap the paneer for something less spicy',
    'no paneer today, something else',
    'I am not vegan',
    'no',
    'eggplant without coriander',
  ])('finds none in "%s"', (text) => {
    expect(findMentionedAllergens(text)).toEqual({ tracked: [], untracked: [] });
  });

  it.each([
    ['I am allergic to mustard', ['mustard']],
    ['allergic to fish, get me lunch', ['fish']],
    ['allergic to sesame seeds so be careful', ['sesame seeds']],
    ['allergic to soy and mustard', []],
  ])('keeps an allergen we do not track: "%s"', (text, untracked) => {
    expect(findMentionedAllergens(text).untracked).toEqual(untracked);
  });

  it('stays fast on very long text', () => {
    const start = performance.now();
    findMentionedAllergens('no nuts or '.repeat(400));
    findMentionedAllergens('allergic to any all the '.repeat(200));
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe('/api/cart/allergens', async () => {
  const { db, close } = await createTestDb();
  const app = createTestApp(db);
  const soyDish = pickDish((d) => d.allergens.includes('soy') && d.veg_type === 'veg');
  let user: TestUser;
  beforeAll(() => seed(db));
  afterAll(close);
  beforeEach(async () => {
    user = await createUser(app);
  });

  it('blocks a dish after one mention, without help from the model', async () => {
    const res = await user.post('/cart/allergens', {
      text: 'chinese please, I am allergic to soy',
    });
    expect(res.status).toBe(200);
    expect(res.body.cart.allergens_checked).toEqual(['soy']);
    expect((await user.add(soyDish.id)).body.error.code).toBe('ALLERGEN_BLOCKED');
  });

  it('returns the cart when nothing was mentioned', async () => {
    const res = await user.post('/cart/allergens', { text: 'something nice' });
    expect(res.body.cart).toMatchObject({ items: [], allergens_checked: [] });
  });

  it('forgets chat mentions when the user asks, but never the profile', async () => {
    const careful = await createUser(app, { allergens: ['peanut'] });
    await careful.post('/cart/allergens', { text: 'no soy, and I am allergic to mustard' });
    const res = await careful.delete('/cart/allergens');
    expect(res.body.cart.allergens_checked).toEqual(['peanut']);
    expect(res.body.cart.warnings).toEqual([]);
  });

  it('checks its input and the token', async () => {
    expect((await user.post('/cart/allergens', {})).status).toBe(400);
    expect((await user.post('/cart/allergens', { text: 'x'.repeat(5000) })).status).toBe(400);
    const { default: request } = await import('supertest');
    expect((await request(app).post('/api/cart/allergens').send({ text: 'hi' })).status).toBe(401);
  });
});
