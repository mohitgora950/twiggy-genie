import { describe, expect, it } from 'vitest';
import { ALLERGENS } from '../src/dataset/schema.js';
import { parseAllergens, untrackedWarnings } from '../src/domain/allergens.js';

describe('parseAllergens', () => {
  it.each([...ALLERGENS])('keeps the dataset name %s', (name) => {
    expect(parseAllergens([name])).toEqual({ tracked: [name], untracked: [] });
  });

  it.each([
    ['nuts', ['peanut', 'tree_nut']],
    ['Tree Nuts', ['tree_nut']],
    ['tree-nut', ['tree_nut']],
    ['prawn', ['shellfish']],
    ['shrimp', ['shellfish']],
    ['crab', ['shellfish']],
    ['MILK', ['dairy']],
    ['wheat', ['gluten']],
    ['eggs', ['egg']],
    ['  peanuts  ', ['peanut']],
    ['peanut allergy', ['peanut']],
    ['cashew nuts', ['tree_nut']],
    ['milk, eggs and wheat', ['dairy', 'gluten', 'egg']],
    ['moongfali', ['peanut']],
    ['मूंगफली', ['peanut']],
    ['doodh aur anda', ['dairy', 'egg']],
  ])('reads %s', (input, tracked) => {
    expect(parseAllergens([input])).toEqual({ tracked, untracked: [] });
  });

  it.each(['mustard', 'Sesame seeds', 'coconut', 'eggplant', 'buckwheat', 'toString', '<b>x</b>'])(
    'keeps %s as an allergen we do not track',
    (input) => {
      expect(parseAllergens([input])).toEqual({ tracked: [], untracked: [input] });
    },
  );

  it('keeps the unknown half of a mixed entry', () => {
    expect(parseAllergens(['peanut and sesame'])).toEqual({
      tracked: ['peanut'],
      untracked: ['sesame'],
    });
  });

  it('removes duplicates and empty answers', () => {
    expect(parseAllergens(['Mustard', 'mustard', 'peanut', 'peanuts', '', 'none', 'N/A'])).toEqual({
      tracked: ['peanut'],
      untracked: ['Mustard'],
    });
  });
});

describe('untrackedWarnings', () => {
  it('names each allergen', () => {
    expect(untrackedWarnings(['mustard'])).toEqual([expect.stringContaining('"mustard"')]);
    expect(untrackedWarnings([])).toEqual([]);
  });
});
