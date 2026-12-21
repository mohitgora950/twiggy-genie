import { Router } from 'express';
import type { Database } from '../db/client.js';
import { getAuth, requireAuth } from '../http/auth.js';
import { countChatMessage } from '../services/chat.js';

export function chatRoutes(db: Database, dailyLimit: number): Router {
  const router = Router();

  // The web app calls this before every chat message. Only the chat costs model quota, so
  // the limit never touches the cart, orders or the MCP tools.
  router.post('/chat/messages', requireAuth(db), async (_req, res) => {
    await countChatMessage(db, getAuth(res).user, dailyLimit);
    res.status(204).end();
  });

  return router;
}
