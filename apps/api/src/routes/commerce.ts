import { Router } from 'express';
import { z } from 'zod';
import type { Database } from '../db/client.js';
import { notFound } from '../errors.js';
import { getAuth, requireAuth } from '../http/auth.js';
import { findCart } from '../repositories/carts.js';
import { findOrder } from '../repositories/orders.js';

const idSchema = z.string().uuid();

export function commerceRoutes(db: Database): Router {
  const router = Router();
  const auth = requireAuth(db);

  router.get('/carts/:id', auth, async (req, res) => {
    const id = idSchema.safeParse(req.params.id);
    const cart = id.success && (await findCart(db, getAuth(res).user.id, id.data));
    if (!cart) throw notFound('Cart');
    res.json({ cart });
  });

  router.get('/orders/:id', auth, async (req, res) => {
    const id = idSchema.safeParse(req.params.id);
    const order = id.success && (await findOrder(db, getAuth(res).user.id, id.data));
    if (!order) throw notFound('Order');
    res.json({ order });
  });

  return router;
}
