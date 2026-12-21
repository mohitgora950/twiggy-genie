import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seed } from '../src/db/seed.js';
import { findUserByToken } from '../src/repositories/tokens.js';
import { countChatMessage } from '../src/services/chat.js';
import { createTestApp, createTestClock, createUser } from './helpers/app.js';
import { createTestDb } from './helpers/db.js';
import { connectMcp, serve } from './helpers/mcp.js';

const LIMIT = 3;
const { db, close } = await createTestDb();
const app = createTestApp(db, createTestClock().clock, { chatDailyLimit: LIMIT });
beforeAll(() => seed(db));
afterAll(close);

type Sender = Pick<Awaited<ReturnType<typeof createUser>>, 'post'>;
async function send(user: Sender, times: number): Promise<number[]> {
  const statuses: number[] = [];
  for (let i = 0; i < times; i++) statuses.push((await user.post('/chat/messages')).status);
  return statuses;
}

describe('the daily chat limit', () => {
  it('stops a user after the last message, with a message a person can read', async () => {
    const user = await createUser(app);
    expect(await send(user, LIMIT)).toEqual([204, 204, 204]);
    const refused = await user.post('/chat/messages');
    expect(refused.status).toBe(429);
    expect(refused.body.error.code).toBe('CHAT_LIMIT_REACHED');
    expect(refused.body.error.message).toContain(`all ${LIMIT} chat messages for today`);
  });

  it('counts each user alone', async () => {
    await send(await createUser(app), LIMIT + 1);
    expect(await send(await createUser(app), 1)).toEqual([204]);
  });

  it('cannot be passed by sending many messages at the same moment', async () => {
    const user = await createUser(app);
    const answers = await Promise.all(Array.from({ length: 12 }, () => send(user, 1)));
    expect(answers.flat().filter((status) => status === 204)).toHaveLength(LIMIT);
  });

  it('is not reset by logging in again', async () => {
    const account = { email: 'limit@example.com', password: 'long enough' };
    const profile = { name: 'Asha', diet: 'veg', allergens: [], city: 'Pune' };
    const enter = async (path: string, body: object) => {
      const { token } = (await request(app).post(path).send(body)).body as { token: string };
      return {
        post: (to: string) => request(app).post(`/api${to}`).auth(token, { type: 'bearer' }),
      };
    };
    const first = await enter('/api/auth/signup', { ...account, ...profile });
    expect(await send(first, LIMIT)).toEqual([204, 204, 204]);
    const second = await enter('/api/auth/login', account);
    expect(await send(second, 1)).toEqual([429]);
  });

  it('starts again at midnight in India', async () => {
    const { token } = await createUser(app);
    const user = await findUserByToken(db, token);
    if (!user) throw new Error('No user');
    const at = (time: string) => countChatMessage(db, user, 1, new Date(time));
    await at('2026-12-21T18:29:00Z');
    await expect(at('2026-12-21T18:29:59Z')).rejects.toMatchObject({ status: 429 });
    await at('2026-12-21T18:30:00Z');
    await expect(at('2026-12-22T00:30:00Z')).rejects.toMatchObject({ status: 429 });
  });

  it('never touches the cart, orders or the MCP tools', async () => {
    const user = await createUser(app);
    await send(user, LIMIT + 1);
    expect((await user.add('D0001')).status).toBe(200);
    expect((await user.post('/orders/preview')).status).toBe(200);
    const server = await serve(app);
    const mcp = await connectMcp(server.url, user.token);
    expect((await mcp.ok('view_cart')).items).toHaveLength(1);
    await mcp.client.close();
    await server.close();
  });

  it('needs a login', async () => {
    expect((await request(app).post('/api/chat/messages')).status).toBe(401);
  });
});
