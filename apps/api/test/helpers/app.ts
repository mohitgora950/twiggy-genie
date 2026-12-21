import request from 'supertest';
import { createApp, type AppOptions } from '../../src/app.js';
import type { Database } from '../../src/db/client.js';
import { createSimulator, type Clock } from '../../src/services/simulator.js';

/** A clock that only moves when a test says so. */
export function createTestClock() {
  let now = Date.now();
  let timers: { at: number; run: () => Promise<void> }[] = [];
  const clock: Clock = {
    now: () => now,
    after: (ms, run) => void timers.push({ at: now + ms, run }),
  };
  return {
    clock,
    pending: () => timers.length,
    /** Forgets all timers and returns to the real time, which the database also uses. */
    reset() {
      now = Date.now();
      timers = [];
    },
    /** Runs every timer that falls due, in order, including ones started on the way. */
    async advance(minutes: number) {
      const end = now + minutes * 60_000;
      for (;;) {
        const [next] = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at);
        if (!next) break;
        timers = timers.filter((t) => t !== next);
        now = Math.max(now, next.at);
        await next.run();
      }
      now = end;
    },
  };
}

export function createTestApp(
  db: Database,
  clock: Clock = createTestClock().clock,
  options?: AppOptions,
) {
  return createApp(db, createSimulator(db, { speed: 1, clock }), options);
}

type Method = 'get' | 'post' | 'patch' | 'delete';

/** A client for one fresh user, created the same way the judges do it. */
export async function createUser(app: ReturnType<typeof createTestApp>, profile: object = {}) {
  const res = await request(app)
    .post('/api/eval/token')
    .send({ diet: 'nonveg', allergens: [], city: 'Bengaluru', ...profile });
  if (res.status !== 200) throw new Error(`No token: ${res.text}`);
  const token: string = res.body.token;
  const call = (method: Method, path: string, body?: object) => {
    const req = request(app)[method](`/api${path}`).auth(token, { type: 'bearer' });
    return body === undefined ? req : req.send(body);
  };
  return {
    token,
    get: (path: string) => call('get', path),
    post: (path: string, body?: object) => call('post', path, body),
    patch: (path: string, body?: object) => call('patch', path, body),
    delete: (path: string) => call('delete', path),
    add: (dish_id: string, rest: object = {}) => call('post', '/cart/items', { dish_id, ...rest }),
  };
}

export type TestUser = Awaited<ReturnType<typeof createUser>>;
