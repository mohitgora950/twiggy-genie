import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listenToOrder } from '../lib/live-order';
import type { Order } from '../lib/types';

class FakeSource {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  readyState = 1;
  close = vi.fn(() => void (this.readyState = 2));
  constructor(readonly url: string) {}
  push(status: string) {
    this.onmessage?.({ data: JSON.stringify({ id: 'o1', status }) } as MessageEvent);
  }
  fail(readyState: number) {
    this.readyState = readyState;
    this.onerror?.({} as Event);
  }
}

let sources: FakeSource[];
let seen: string[];
let stop: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  sources = [];
  seen = [];
  stop = listenToOrder(
    'o1',
    (order: Order) => seen.push(order.status),
    (url) => {
      const source = new FakeSource(url);
      sources.push(source);
      return source;
    },
  );
});
afterEach(() => vi.useRealTimers());

describe('listenToOrder', () => {
  it('reports each change and hangs up when the order is delivered', () => {
    expect(sources[0]?.url).toBe('/api/orders/o1/events');
    ['PLACED', 'ACCEPTED', 'DELIVERED'].forEach((status) => sources[0]?.push(status));
    expect(seen).toEqual(['PLACED', 'ACCEPTED', 'DELIVERED']);
    // Otherwise the browser would connect again for ever.
    expect(sources[0]?.close).toHaveBeenCalled();
  });

  it('leaves a lost connection to the browser', () => {
    sources[0]?.fail(0);
    vi.advanceTimersByTime(600_000);
    expect(sources).toHaveLength(1);
  });

  it('tries again after a refusal, but not for ever', () => {
    sources[0]?.fail(2);
    vi.advanceTimersByTime(5_000);
    expect(sources).toHaveLength(2);
    for (let i = 0; i < 20; i++) {
      sources.at(-1)?.fail(2);
      vi.advanceTimersByTime(60_000);
    }
    expect(sources).toHaveLength(6);
  });

  it('stops when the card is gone, also while it waits', () => {
    sources[0]?.fail(2);
    stop();
    vi.advanceTimersByTime(600_000);
    expect(sources).toHaveLength(1);
  });
});
