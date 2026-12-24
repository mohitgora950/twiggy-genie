import { expect, it } from 'vitest';
import { dishes } from '../../api/test/helpers/dataset.js';
import { ideasFor } from '../components/ideas';

const at = (time: string) => ideasFor(new Date(`2026-12-24T${time}:00+05:30`));

it.each([
  ['05:00', 'A light breakfast'],
  ['10:59', 'A light breakfast'],
  ['11:00', 'A light lunch under ₹300'],
  ['17:30', 'An evening snack under ₹200'],
  ['19:00', 'A light dinner for two'],
  ['22:59', 'A light dinner for two'],
  ['23:00', 'A late snack in 30 minutes'],
  ['01:00', 'A late snack in 30 minutes'],
  ['04:59', 'A late snack in 30 minutes'],
])('at %s suggests "%s"', (time, idea) => expect(at(time)).toContain(idea));

it('never names a dish, because no dish is sold in every city', () => {
  const words = new Set(dishes.flatMap(({ name }) => name.toLowerCase().match(/[a-z]{4,}/g) ?? []));
  const hours = Array.from({ length: 24 }, (_, hour) => `${String(hour).padStart(2, '0')}:00`);
  const used = hours.flatMap(at).flatMap((idea) => idea.toLowerCase().match(/[a-z]+/g) ?? []);
  expect(used.filter((word) => words.has(word))).toEqual([]);
});
