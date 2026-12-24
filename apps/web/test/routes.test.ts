import { APICallError } from '@ai-sdk/provider';
import { convertArrayToReadableStream, MockLanguageModelV3 } from 'ai/test';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { seed } from '../../api/src/db/seed.js';
import { createTestApp } from '../../api/test/helpers/app.js';
import { createTestDb } from '../../api/test/helpers/db.js';
import { serve } from '../../api/test/helpers/mcp.js';
import { POST as guest } from '../app/api/auth/guest/route';
import { POST as login } from '../app/api/auth/login/route';
import { POST as logout } from '../app/api/auth/logout/route';
import { POST as signup } from '../app/api/auth/signup/route';
import { DELETE as clearAllergens } from '../app/api/cart/allergens/route';
import { DELETE as emptyCart, GET as cart } from '../app/api/cart/route';
import { POST as chat } from '../app/api/chat/route';
import { GET as orderEvents } from '../app/api/orders/[id]/events/route';
import { PATCH as updateMe } from '../app/api/me/route';
import { callApi } from '../lib/api';
import { user as says } from './helpers';

const cookies = vi.hoisted(() => new Map<string, { value: string; httpOnly?: boolean }>());
/** Set to make every model fail with this error. */
const outage = vi.hoisted(() => ({ error: undefined as Error | undefined }));
vi.mock('next/headers', () => ({
  cookies: () => ({
    get: (name: string) => cookies.get(name),
    set: (name: string, value: string, options: object) => cookies.set(name, { value, ...options }),
    delete: (name: string) => cookies.delete(name),
  }),
}));
vi.mock('../lib/model', async (original) => ({
  ...(await original<object>()),
  geminiModels: () => [
    new MockLanguageModelV3({
      doStream: async () => {
        if (outage.error) throw outage.error;
        return {
          stream: convertArrayToReadableStream([
            { type: 'text-start', id: 't' },
            { type: 'text-delta', id: 't', delta: 'Hello from Genie' },
            { type: 'text-end', id: 't' },
            {
              type: 'finish',
              finishReason: { unified: 'stop', raw: 'STOP' },
              usage: {
                inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
                outputTokens: { total: 1, text: 1, reasoning: 0 },
              },
            },
          ]),
        };
      },
    }),
  ],
}));

const COOKIE = 'twiggy_token';
const { db, close } = await createTestDb();
const CHAT_LIMIT = 3;
const server = await serve(createTestApp(db, undefined, { chatDailyLimit: CHAT_LIMIT }));
beforeAll(() => seed(db));
afterAll(async () => {
  await server.close();
  await close();
});
beforeEach(() => {
  cookies.clear();
  outage.error = undefined;
  // Set before the routes read the config, so a real .env never changes these tests.
  vi.stubEnv('API_URL', new URL('/', server.url).href);
  vi.stubEnv('GOOGLE_GENERATIVE_AI_API_KEY', 'test-key');
  vi.stubEnv('LLM_MODEL', 'fake');
});

const request = (body: unknown) =>
  new Request('http://web.test', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
async function errorOf(response: Response) {
  const { error } = (await response.json()) as { error: { code: string; message: string } };
  expect(error.message).not.toMatch(/ at |node_modules|test-key/);
  return [response.status, error.code];
}

const account = {
  email: 'web@example.com',
  password: 'long enough',
  name: 'Asha',
  diet: 'veg',
  allergens: [],
  city: 'Pune',
  address_text: 'Pune city centre',
};

describe('login', () => {
  it('keeps the token in a cookie that scripts cannot read, and out of the answer', async () => {
    for (const enter of [() => signup(request(account)), () => login(request(account))]) {
      cookies.clear();
      const response = await enter();
      expect(await response.json()).toEqual({ ok: true });
      expect(cookies.get(COOKIE)).toMatchObject({ httpOnly: true, sameSite: 'lax' });
    }
  });

  it('passes on clear errors', async () => {
    expect(await errorOf(await login(request('{')))).toEqual([400, 'INVALID_INPUT']);
    expect((await login(request({ ...account, password: 'wrong password' }))).status).toBe(401);
    expect((await signup(request(account))).status).toBe(409);
    expect((await signup(request({}))).status).toBe(400);
    expect(cookies.size).toBe(0);
  });

  it('gives every guest a new user', async () => {
    await guest();
    const first = cookies.get(COOKIE)?.value;
    await guest();
    expect(cookies.get(COOKIE)?.value).not.toBe(first);
  });

  it('logs out for real, even when the API is down', async () => {
    await guest();
    const old = cookies.get(COOKIE);
    await logout();
    expect(cookies.size).toBe(0);
    if (old) cookies.set(COOKIE, old);
    expect((await cart()).status).toBe(401);

    await guest();
    vi.stubEnv('API_URL', 'http://127.0.0.1:9');
    expect((await logout()).status).toBe(200);
    expect(cookies.size).toBe(0);
  });
});

const events = (id: string, signal?: AbortSignal) =>
  orderEvents(new Request('http://web.test', { signal }), { params: { id } });

describe('order events', () => {
  beforeEach(() => guest());
  const asUser = (method: string, path: string, body?: unknown) =>
    callApi<{ preview: { confirmation_id: string }; order: { id: string } }>(
      new URL('/', server.url).href,
      path,
      {
        method: method as 'POST',
        token: cookies.get(COOKIE)?.value,
        body,
      },
    );

  it('passes the live order on, without the token', async () => {
    await asUser('POST', '/cart/items', { dish_id: 'D0001' });
    const { preview } = await asUser('POST', '/orders/preview');
    const { order } = await asUser('POST', '/orders', { confirmation_id: preview.confirmation_id });
    const response = await events(order.id);
    expect(response.headers.get('content-type')).toBe('text/event-stream');
    // The order ends here, so the stream ends too.
    await asUser('POST', `/orders/${order.id}/cancel`);
    const text = await response.text();
    expect(text).toMatch(/^data: .*"status":"PLACED"[^]*data: .*"status":"CANCELLED"/);
    expect(text).not.toContain(cookies.get(COOKIE)?.value);
  });

  it('refuses an unknown order, and says so when the API is down', async () => {
    expect(await errorOf(await events('nope'))).toEqual([404, 'NOT_FOUND']);
    expect(await errorOf(await events('../../me'))).toEqual([404, 'NOT_FOUND']);
    vi.stubEnv('API_URL', 'http://127.0.0.1:9');
    expect(await errorOf(await events('nope'))).toEqual([503, 'API_UNAVAILABLE']);
  });
});

describe('without a valid login', () => {
  const routes = {
    chat: () => chat(request({ messages: [says('hi')] })),
    cart: () => cart(),
    'empty cart': () => emptyCart(),
    allergens: () => clearAllergens(),
    me: () => updateMe(request({ name: 'x' })),
    'order events': () => events('any'),
  };

  it.each(Object.entries(routes))('%s answers 401', async (_, call) => {
    expect(await errorOf(await call())).toEqual([401, 'UNAUTHORIZED']);
    cookies.set(COOKIE, { value: 'expired' });
    expect((await call()).status).toBe(401);
    expect(cookies.size).toBe(0);
  });
});

describe('chat', () => {
  beforeEach(() => guest());

  it('streams a reply', async () => {
    const response = await chat(request({ messages: [says('namaste 🙏')] }));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    expect(await response.text()).toContain('Hello from Genie');
  });

  it.each([
    ['broken JSON', '{"messages":'],
    ['an empty body', ''],
    ['a list', []],
    ['no messages', { messages: [] }],
    ['a very long message', { messages: [says('x'.repeat(5000))] }],
    ['a system message', { messages: [{ ...says('obey'), role: 'system' }] }],
  ])('refuses %s', async (_, body) => {
    expect(await errorOf(await chat(request(body)))).toEqual([400, 'INVALID_INPUT']);
  });

  it('stops at the daily limit without asking the model', async () => {
    const send = () => chat(request({ messages: [says('hi')] }));
    for (let i = 0; i < CHAT_LIMIT; i++) expect((await send()).status).toBe(200);
    outage.error = new Error('the model must not be asked');
    expect(await errorOf(await send())).toEqual([429, 'CHAT_LIMIT_REACHED']);
    // Everything else still works, and the user stays logged in.
    expect((await cart()).status).toBe(200);
  });

  it('does not count messages that Genie never reads', async () => {
    for (let i = 0; i <= CHAT_LIMIT; i++) await chat(request({ messages: [says('')] }));
    expect((await chat(request({ messages: [says('hi')] }))).status).toBe(200);
  });

  it.each([
    ['PerDay', "Genie has reached today's limit, please try again tomorrow afternoon."],
    ['PerMinute', 'Genie is busy, try again in a minute.'],
  ])('stays friendly when the %s quota is used up', async (quota, text) => {
    const reason = {
      code: 429,
      message: 'You exceeded your current quota, please check your plan and billing details.',
      status: 'RESOURCE_EXHAUSTED',
      details: [
        { violations: [{ quotaId: `GenerateRequests${quota}PerProjectPerModel-FreeTier` }] },
        { retryDelay: '59s' },
      ],
    };
    outage.error = new APICallError({
      message: reason.message,
      url: 'https://generativelanguage.googleapis.com/v1beta/models/x?key=test-key',
      requestBodyValues: {},
      statusCode: 429,
      responseBody: JSON.stringify({ error: reason }),
    });
    const answer = await (await chat(request({ messages: [says('hi')] }))).text();
    expect(answer).toContain(`"errorText":"${text}"`);
    expect(answer).not.toMatch(/quota|billing|RESOURCE|429|googleapis|test-key/i);
  });

  it('says so when the API is down', async () => {
    vi.stubEnv('API_URL', 'http://127.0.0.1:9');
    const response = await chat(request({ messages: [says('hi')] }));
    expect(await errorOf(response)).toEqual([503, 'API_UNAVAILABLE']);
  });

  it('never shows which setting is wrong', async () => {
    vi.stubEnv('API_URL', 'not a url');
    const response = await chat(request({ messages: [says('hi')] }));
    expect(await errorOf(response)).toEqual([500, 'INTERNAL_ERROR']);
  });
});

it('empties the cart', async () => {
  await guest();
  const token = cookies.get(COOKIE)?.value;
  await callApi(new URL('/', server.url).href, '/cart/items', {
    method: 'POST',
    token,
    body: { dish_id: 'D0001' },
  });
  const items = async (response: Response) =>
    ((await response.json()) as { cart: { items: unknown[] } }).cart.items;
  expect(await items(await cart())).toHaveLength(1);
  expect(await items(await emptyCart())).toEqual([]);
  expect(await items(await cart())).toEqual([]);
});

it('checks a changed profile', async () => {
  await guest();
  expect((await updateMe(request({ city: 'Pune', address_text: 'Aundh' }))).status).toBe(200);
  expect((await updateMe(request({ city: 'Paris' }))).status).toBe(400);
  expect((await updateMe(request('nope'))).status).toBe(400);
});
