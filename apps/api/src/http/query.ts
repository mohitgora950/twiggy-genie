import type { Request } from 'express';

/**
 * Query strings only hold text. Converts the named fields so that REST and MCP share
 * one schema; anything that does not convert is left for the schema to reject.
 */
export function readQuery(
  query: Request['query'],
  { numbers, booleans }: { numbers: string[]; booleans: string[] },
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(query).map(([key, value]) => {
      if (key === 'extra_allergens' && typeof value === 'string') return [key, value.split(',')];
      if (numbers.includes(key) && typeof value === 'string' && value.trim() !== '') {
        const number = Number(value);
        return [key, Number.isNaN(number) ? value : number];
      }
      if (booleans.includes(key) && (value === 'true' || value === 'false')) {
        return [key, value === 'true'];
      }
      return [key, value];
    }),
  );
}
