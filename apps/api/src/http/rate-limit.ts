import type { Request, RequestHandler, Response } from 'express';
import { AppError } from '../errors.js';

const WINDOW_MS = 60_000;
/** Above this many callers, finished windows are thrown away before a new one starts. */
const CLEAN_ABOVE = 1000;

/** How many tries one caller has in a minute. Nothing here ever limits the MCP server. */
export interface RateLimits {
  /** Generous, because the judges' tests create a user for every task. */
  evalTokens: number;
  signups: number;
  /** Wrong passwords for one account from one address. */
  failedLogins: number;
}

export const RATE_LIMITS: RateLimits = { evalTokens: 60, signups: 20, failedLogins: 10 };

/** Counts in memory. That is enough for one server, and a restart only makes it milder. */
export function createRateLimiter(max: number, now: () => number = Date.now) {
  const windows = new Map<string, { count: number; endsAt: number }>();
  return {
    /** Counts one try. Throws when the caller has none left, and says when to come back. */
    take(key: string, res: Response): void {
      const time = now();
      let window = windows.get(key);
      if (!window || window.endsAt <= time) {
        if (windows.size > CLEAN_ABOVE) {
          for (const [old, { endsAt }] of windows) if (endsAt <= time) windows.delete(old);
        }
        window = { count: 0, endsAt: time + WINDOW_MS };
        windows.set(key, window);
      }
      if (window.count >= max) {
        const seconds = Math.ceil((window.endsAt - time) / 1000);
        res.setHeader('Retry-After', String(seconds));
        const message = `Too many tries. Please wait ${seconds} seconds and try again.`;
        throw new AppError(429, 'TOO_MANY_REQUESTS', message);
      }
      window.count++;
    },
    /** Gives one try back, for example after a correct password. */
    giveBack(key: string): void {
      const window = windows.get(key);
      if (window) window.count--;
    },
  };
}

/**
 * The caller's address. Behind a hosting proxy it is in a header. Anyone could send such a
 * header themselves, so it is only read when the app really runs behind a proxy.
 */
export function clientAddress(req: Request, behindProxy: boolean): string {
  const forwarded = req.get('cf-connecting-ip') ?? req.get('x-forwarded-for')?.split(',')[0];
  return (behindProxy && forwarded?.trim()) || req.ip || 'unknown';
}

export function limitByAddress(max: number, behindProxy: boolean): RequestHandler {
  const limiter = createRateLimiter(max);
  return (req, res, next) => {
    limiter.take(clientAddress(req, behindProxy), res);
    next();
  };
}
