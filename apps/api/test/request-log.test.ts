import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seed } from '../src/db/seed.js';
import { createTestApp } from './helpers/app.js';
import { createTestDb } from './helpers/db.js';

const { db, close } = await createTestDb();
beforeAll(() => seed(db));
afterAll(close);

describe('the request log', () => {
  it('has one line per request, without anything private', async () => {
    const lines: string[] = [];
    const app = createTestApp(db, undefined, { log: (line) => lines.push(line) });
    const secret = 'hunter2-secret';
    const { body } = await request(app)
      .post('/api/eval/token')
      .set('CF-Connecting-IP', '7.7.7.7')
      .send({ diet: 'veg', allergens: [], city: 'Pune' });
    await request(app)
      .post('/api/auth/login')
      .send({ email: 'demo@twiggy.test', password: secret });
    await request(app)
      .get(`/api/restaurants?query=${secret}&token=${body.token}`)
      .auth(body.token, { type: 'bearer' });
    const call = (name: string) =>
      request(app)
        .post('/mcp')
        .auth(body.token, { type: 'bearer' })
        .send({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: {} } });
    await call('view_cart');
    await call(secret);
    await request(app).get('/api/nope');
    await request(app).get('/health');

    const all = lines.join('\n');
    for (const leak of [secret, body.token, 'demo@twiggy.test', '7.7.7.7', 'Bearer', 'query']) {
      expect(all).not.toContain(leak);
    }
    expect(lines.map((line) => JSON.parse(line))).toMatchObject([
      { method: 'POST', path: '/api/eval/token', status: 200 },
      { path: '/api/auth/login', status: 401, error: 'BAD_CREDENTIALS' },
      { method: 'GET', path: '/api/restaurants', status: 400, error: 'INVALID_INPUT' },
      { path: '/mcp', tool: 'view_cart', status: 200 },
      { path: '/mcp' },
      { path: '/api/nope', status: 404, error: 'NOT_FOUND' },
    ]);
  });
});

it('shows on /health which commit is live, without the database', async () => {
  const broken = { select: () => Promise.reject(new Error('down')) } as unknown as typeof db;
  const app = createTestApp(broken, undefined, { version: 'abc1234' });
  expect((await request(app).get('/health')).body).toEqual({ status: 'ok', version: 'abc1234' });
});
