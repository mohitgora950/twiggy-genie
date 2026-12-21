import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { seed } from '../src/db/seed.js';
import { createApp } from '../src/app.js';
import { createSimulator } from '../src/services/simulator.js';
import { createTestClock, createUser, type TestUser } from './helpers/app.js';
import { pickDish } from './helpers/dataset.js';
import { createTestDb } from './helpers/db.js';
import { connectMcp, serve } from './helpers/mcp.js';

const { db, close } = await createTestDb();
const time = createTestClock();
const simulator = createSimulator(db, { speed: 1, clock: time.clock });
/** How many streams are waiting for news right now. */
let waiting = 0;
const { subscribe } = simulator;
simulator.subscribe = (id, listener) => {
  waiting++;
  const stop = subscribe(id, listener);
  return () => {
    waiting--;
    stop();
  };
};
const app = createApp(db, simulator);
const server = await serve(app);
const cheap = pickDish((d) => d.price < 150);
beforeAll(() => seed(db));
afterAll(async () => {
  await server.close();
  await close();
});

let user: TestUser;
beforeEach(async () => {
  time.reset();
  user = await createUser(app);
});

async function placeOrder(who = user) {
  await who.add(cheap.id);
  const { confirmation_id } = (await who.post('/orders/preview')).body.preview;
  return (await who.post('/orders', { confirmation_id })).body.order as {
    id: string;
    eta_minutes: number;
  };
}

function open(id: string, token = user.token, signal?: AbortSignal) {
  return fetch(new URL(`/api/orders/${id}/events`, server.url), {
    headers: { Authorization: `Bearer ${token}` },
    signal,
  });
}

/** Reads one event at a time. Returns null when the server has closed the stream. */
function reader(response: Response) {
  if (!response.body) throw new Error('No stream');
  const stream = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let text = '';
  return async () => {
    while (!text.includes('\n\n')) {
      const { done, value } = await stream.read();
      if (done) return null;
      text += value;
    }
    const [event = '', ...rest] = text.split('\n\n');
    text = rest.join('\n\n');
    return JSON.parse(event.replace(/^data: /, '')) as {
      id: string;
      status: string;
      history: { status: string }[];
    };
  };
}

describe('live order updates', () => {
  it('pushes every status until the order is delivered, then ends', async () => {
    const order = await placeOrder();
    const response = await open(order.id);
    expect(response.headers.get('content-type')).toBe('text/event-stream');
    const next = reader(response);
    expect(await next()).toMatchObject({ id: order.id, status: 'PLACED' });
    for (const [share, status] of [
      [0.1, 'ACCEPTED'],
      [0.3, 'PREPARING'],
      [0.3, 'OUT_FOR_DELIVERY'],
      [0.31, 'DELIVERED'],
    ] as const) {
      await time.advance(order.eta_minutes * share + 0.01);
      expect((await next())?.status).toBe(status);
    }
    expect(await next()).toBeNull();
  });

  it.each(['REST', 'MCP'])('pushes a cancel that came through %s', async (way) => {
    const order = await placeOrder();
    const next = reader(await open(order.id));
    await next();
    if (way === 'REST') await user.post(`/orders/${order.id}/cancel`);
    else {
      const mcp = await connectMcp(server.url, user.token);
      await mcp.ok('cancel_order', { order_id: order.id });
      await mcp.client.close();
    }
    expect((await next())?.history.map((h) => h.status)).toEqual(['PLACED', 'CANCELLED']);
    expect(await next()).toBeNull();
  });

  it('answers at once and ends for an order that is already over', async () => {
    const order = await placeOrder();
    await time.advance(order.eta_minutes + 1);
    const next = reader(await open(order.id.toUpperCase()));
    expect((await next())?.status).toBe('DELIVERED');
    expect(await next()).toBeNull();
  });

  it('shows an order only to its owner', async () => {
    const order = await placeOrder();
    const other = await createUser(app);
    for (const response of [
      await open(order.id, other.token),
      await open('not-an-id'),
      await open('00000000-0000-4000-8000-000000000000'),
    ]) {
      expect(response.status).toBe(404);
      expect(await response.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
    }
    expect((await open(order.id, 'wrong')).status).toBe(401);
  });

  it('serves two tabs, and forgets a tab that was closed', async () => {
    const order = await placeOrder();
    const tab = new AbortController();
    const first = reader(await open(order.id));
    const second = reader(await open(order.id, user.token, tab.signal));
    await first();
    await second();
    expect(waiting).toBe(2);
    tab.abort();
    await vi.waitFor(() => expect(waiting).toBe(1));
    await time.advance(order.eta_minutes * 0.1 + 0.01);
    expect((await first())?.status).toBe('ACCEPTED');
    await time.advance(order.eta_minutes);
    await vi.waitFor(() => expect(waiting).toBe(0));
  });
});
