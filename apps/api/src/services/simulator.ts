import type { Database } from '../db/client.js';
import { nextStage, type OrderStatus } from '../domain/order-status.js';
import { logError } from '../http/errors.js';
import { listUnfinishedOrders, moveOrder } from '../repositories/orders.js';

const MINUTE_MS = 60_000;
const RETRY_MS = 5_000;

/** Time and timers, replaced in tests so they do not have to wait. */
export interface Clock {
  now(): number;
  after(ms: number, run: () => Promise<void>): void;
}

const systemClock: Clock = {
  now: () => Date.now(),
  // unref: a waiting order must not keep the process alive during shutdown.
  after: (ms, run) => void setTimeout(() => void run(), ms).unref(),
};

interface WatchedOrder {
  id: string;
  status: OrderStatus;
  placedAt: Date;
  etaMinutes: number;
}

export interface Simulator {
  /** Real minutes for an ETA at this speed. */
  realMinutes(etaMinutes: number): number;
  watch(order: WatchedOrder): void;
  /** Calls the listener after every status change of one order, until it is stopped. */
  subscribe(orderId: string, listener: () => void): () => void;
  /** Tells the listeners that an order changed. */
  announce(orderId: string): void;
  resume(): Promise<void>;
}

/**
 * Moves orders through their stages with one timer per order. A speed of 10 turns a
 * 30 minute ETA into 3 minutes. Nothing is polled, so an idle database can sleep.
 */
export function createSimulator(
  db: Database,
  { speed, clock = systemClock }: { speed: number; clock?: Clock },
): Simulator {
  /** In memory, like the timers: there is one server. */
  const listeners = new Map<string, Set<() => void>>();

  function subscribe(orderId: string, listener: () => void): () => void {
    const all = listeners.get(orderId) ?? new Set();
    listeners.set(orderId, all.add(listener));
    return () => {
      all.delete(listener);
      if (all.size === 0 && listeners.get(orderId) === all) listeners.delete(orderId);
    };
  }

  function announce(orderId: string): void {
    listeners.get(orderId)?.forEach((listener) => listener());
  }

  function watch(order: WatchedOrder): void {
    const next = nextStage(order.status);
    if (!next) return;

    const dueAt = order.placedAt.getTime() + (order.etaMinutes * MINUTE_MS * next.at) / speed;
    const advance = async (): Promise<void> => {
      try {
        const moved = await moveOrder(db, order.id, [order.status], next.status);
        // Not moved means it was cancelled, so there is nothing left to do.
        if (!moved) return;
        announce(order.id);
        watch({ ...order, status: next.status });
      } catch (error) {
        logError(error);
        clock.after(RETRY_MS, advance);
      }
    };
    clock.after(Math.max(0, dueAt - clock.now()), advance);
  }

  /** Timers live in memory, so a restarted server picks up unfinished orders here. */
  async function resume(): Promise<void> {
    try {
      (await listUnfinishedOrders(db)).forEach(watch);
    } catch (error) {
      logError(error);
      clock.after(RETRY_MS, resume);
    }
  }

  return {
    realMinutes: (etaMinutes) => etaMinutes / speed,
    watch,
    subscribe,
    announce,
    resume,
  };
}
