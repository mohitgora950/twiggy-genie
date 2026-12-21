import type { Response } from 'express';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seed } from '../src/db/seed.js';
import { createRateLimiter, RATE_LIMITS } from '../src/http/rate-limit.js';
import { createTestApp } from './helpers/app.js';
import { createTestDb } from './helpers/db.js';
import { connectMcp, serve } from './helpers/mcp.js';

const { db, close } = await createTestDb();
beforeAll(() => seed(db));
afterAll(close);

const limits = { evalTokens: 3, signups: 2, failedLogins: 3 };
const createLimited = (behindProxy = true) =>
  createTestApp(db, undefined, { rateLimits: limits, behindProxy });
type App = ReturnType<typeof createLimited>;

const profile = { diet: 'veg', allergens: [], city: 'Pune' };
const token = (app: App, address = '1.1.1.1') =>
  request(app).post('/api/eval/token').set('CF-Connecting-IP', address).send(profile);
const login = (app: App, password: string, address = '1.1.1.1', email = 'demo@twiggy.test') =>
  request(app).post('/api/auth/login').set('CF-Connecting-IP', address).send({ email, password });
async function statuses(count: number, send: () => PromiseLike<{ status: number }>) {
  const seen: number[] = [];
  for (let i = 0; i < count; i++) seen.push((await send()).status);
  return seen;
}

describe('rate limits', () => {
  it('stop too many test tokens from one address, and say when to come back', async () => {
    const app = createLimited();
    expect(await statuses(3, () => token(app))).toEqual([200, 200, 200]);
    const refused = await token(app);
    expect(refused.status).toBe(429);
    expect(refused.body.error.code).toBe('TOO_MANY_REQUESTS');
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(50);
    expect((await token(app, '2.2.2.2')).status).toBe(200);
  });

  it('stop guessing one password, but nobody else is locked out', async () => {
    const app = createLimited();
    expect(await statuses(4, () => login(app, 'wrong password'))).toEqual([401, 401, 401, 429]);
    expect((await login(app, 'twiggy-demo')).status).toBe(429);
    expect((await login(app, 'twiggy-demo', '2.2.2.2')).status).toBe(200);
    expect((await login(app, 'x', '1.1.1.1', 'other@twiggy.test')).status).toBe(401);
  });

  it('do not count correct passwords, and hold when many tries arrive at once', async () => {
    const app = createLimited();
    expect(new Set(await statuses(6, () => login(app, 'twiggy-demo')))).toEqual(new Set([200]));
    const tries = await Promise.all(Array.from({ length: 10 }, () => login(app, 'wrong one')));
    expect(tries.filter(({ status }) => status === 401)).toHaveLength(3);
  });

  it('do not count a login that failed because the database is down', async () => {
    const down = drizzle(new Pool({ connectionString: 'postgresql://u:p@127.0.0.1:9/x' }));
    const app = createTestApp(down as unknown as typeof db, undefined, { rateLimits: limits });
    expect(new Set(await statuses(6, () => login(app, 'twiggy-demo')))).toEqual(new Set([503]));
  });

  it('stop too many new accounts', async () => {
    const app = createLimited();
    let count = 0;
    const signup = () =>
      request(app)
        .post('/api/auth/signup')
        .send({ ...profile, name: 'A', email: `s${count++}@x.com`, password: 'long enough' });
    expect(await statuses(3, signup)).toEqual([201, 201, 429]);
  });

  it('never apply to the MCP server', async () => {
    const app = createLimited();
    const server = await serve(app);
    const mcp = await connectMcp(server.url, (await token(app)).body.token);
    for (let i = 0; i < 30; i++) await mcp.ok('view_cart');
    await mcp.client.close();
    await server.close();
  });

  it('cannot be passed with a made-up address when there is no proxy', async () => {
    const app = createLimited(false);
    let i = 0;
    expect(await statuses(4, () => token(app, `9.9.9.${i++}`))).toEqual([200, 200, 200, 429]);
  });

  it('leave room for a full round of the judges', () => {
    expect(RATE_LIMITS.evalTokens).toBeGreaterThanOrEqual(4 * 15);
  });

  it('end after a minute, and forget old callers', () => {
    let now = 0;
    const limiter = createRateLimiter(1, () => now);
    const res = { setHeader: () => undefined } as unknown as Response;
    limiter.take('a', res);
    expect(() => limiter.take('a', res)).toThrow('wait 60 seconds');
    now = 59_999;
    expect(() => limiter.take('a', res)).toThrow('wait 1 seconds');
    now = 60_000;
    expect(() => limiter.take('a', res)).not.toThrow();
  });
});
