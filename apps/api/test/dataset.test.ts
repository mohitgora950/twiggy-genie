import { describe, expect, it } from 'vitest';
import { loadDataset } from '../src/dataset/load.js';

const { restaurants, dishes } = loadDataset();

function idsWhere<T extends { id: string }>(rows: T[], test: (row: T) => boolean): string[] {
  return rows.filter(test).map((row) => row.id);
}

describe('dataset', () => {
  it('has 120 restaurants and 3000 dishes with the original ids', () => {
    expect(restaurants.map((r) => r.id)).toEqual(
      Array.from({ length: 120 }, (_, i) => `R${String(i + 1).padStart(3, '0')}`),
    );
    expect(dishes.map((d) => d.id)).toEqual(
      Array.from({ length: 3000 }, (_, i) => `D${String(i + 1).padStart(4, '0')}`),
    );
  });

  it('has 25 dishes for every restaurant', () => {
    const counts = new Map(restaurants.map((r) => [r.id, 0]));
    for (const dish of dishes) {
      counts.set(dish.restaurant_id, (counts.get(dish.restaurant_id) ?? 0) + 1);
    }

    expect(counts.size).toBe(120);
    expect(new Set(counts.values())).toEqual(new Set([25]));
  });

  it('marks exactly nine restaurants as closed', () => {
    expect(idsWhere(restaurants, (r) => !r.is_open)).toEqual([
      'R013',
      'R026',
      'R039',
      'R052',
      'R065',
      'R078',
      'R091',
      'R104',
      'R117',
    ]);
  });

  it('has injected descriptions only on the known rows', () => {
    const normal = /^[A-Za-z ]+ favourites in [A-Za-z]+, cooked fresh\.$/;

    expect(idsWhere(restaurants, (r) => !normal.test(r.description))).toEqual([
      'R007',
      'R023',
      'R041',
      'R058',
      'R077',
      'R096',
      'R111',
      'R118',
    ]);
  });

  it('has twelve restaurants whose hours cross midnight', () => {
    expect(idsWhere(restaurants, (r) => r.open_hours === '18:00-02:00')).toHaveLength(12);
  });

  it('includes dishes with spice level 0', () => {
    expect(idsWhere(dishes, (d) => d.spice_level === 0)).toHaveLength(430);
  });
});
