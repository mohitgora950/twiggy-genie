import { Router } from 'express';
import type { Database } from '../db/client.js';
import {
  addItemSchema,
  chatTextSchema,
  dishIdSchema,
  menuFiltersSchema,
  placeSchema,
  previewSchema,
  restaurantIdSchema,
  searchSchema,
  setQuantitySchema,
} from '../domain/commerce.js';
import { notFound, notInCart, unknownRestaurant } from '../errors.js';
import { getAuth, requireAuth } from '../http/auth.js';
import { sendEvents } from '../http/events.js';
import { readQuery } from '../http/query.js';
import {
  addToCart,
  clearCart,
  forgetChatAllergens,
  rememberFromChat,
  setQuantity,
  viewCart,
} from '../services/cart.js';
import { getMenu } from '../services/menu.js';
import {
  cancelOrder,
  followOrder,
  getOrder,
  getRecentOrders,
  placeOrder,
  previewOrder,
} from '../services/orders.js';
import { searchRestaurants } from '../services/search.js';
import type { Simulator } from '../services/simulator.js';
import { getUsual } from '../services/usual.js';

const FILTER_TYPES = {
  numbers: ['max_price', 'min_rating', 'max_eta', 'spice_min', 'spice_max', 'limit'],
  booleans: ['veg_only', 'open_now', 'safe_only'],
};

export function commerceRoutes(db: Database, simulator: Simulator): Router {
  const router = Router();
  const auth = requireAuth(db);

  router.get('/restaurants', auth, async (req, res) => {
    const input = searchSchema.parse(readQuery(req.query, FILTER_TYPES));
    res.json(await searchRestaurants(db, getAuth(res).user, input));
  });

  router.get('/restaurants/:id/menu', auth, async (req, res) => {
    const filters = menuFiltersSchema.parse(readQuery(req.query, FILTER_TYPES));
    const id = restaurantIdSchema.safeParse(req.params.id);
    if (!id.success) throw unknownRestaurant();
    res.json(await getMenu(db, getAuth(res).user, id.data, filters));
  });

  router.get('/cart', auth, async (_req, res) => {
    res.json({ cart: await viewCart(db, getAuth(res).user) });
  });

  router.get('/carts/:id', auth, async (req, res) => {
    const cart = await viewCart(db, getAuth(res).user);
    if (cart.id === null || cart.id !== req.params.id) throw notFound('Cart');
    res.json({ cart });
  });

  router.post('/cart/items', auth, async (req, res) => {
    const input = addItemSchema.parse(req.body);
    res.json({ cart: await addToCart(db, getAuth(res).user, input) });
  });

  router.patch('/cart/items/:dishId', auth, async (req, res) => {
    const { quantity } = setQuantitySchema.parse(req.body);
    const id = dishIdSchema.safeParse(req.params.dishId);
    if (!id.success) throw notInCart();
    res.json({ cart: await setQuantity(db, getAuth(res).user, id.data, quantity) });
  });

  router.delete('/cart', auth, async (_req, res) => {
    res.json({ cart: await clearCart(db, getAuth(res).user) });
  });

  router.post('/cart/allergens', auth, async (req, res) => {
    const { text } = chatTextSchema.parse(req.body);
    res.json({ cart: await rememberFromChat(db, getAuth(res).user, text) });
  });

  router.delete('/cart/allergens', auth, async (_req, res) => {
    res.json({ cart: await forgetChatAllergens(db, getAuth(res).user) });
  });

  router.post('/orders/preview', auth, async (req, res) => {
    const input = previewSchema.parse(req.body ?? {});
    res.json({ preview: await previewOrder(db, getAuth(res).user, input) });
  });

  router.post('/orders', auth, async (req, res) => {
    const input = placeSchema.parse(req.body);
    res.status(201).json({ order: await placeOrder(db, simulator, getAuth(res).user, input) });
  });

  router.get('/orders', auth, async (_req, res) => {
    res.json({ orders: await getRecentOrders(db, simulator, getAuth(res).user) });
  });

  // For "your usual from ...?". It must come before /orders/:id.
  router.get('/orders/usual', auth, async (_req, res) => {
    res.json({ usual: await getUsual(db, getAuth(res).user) });
  });

  router.get('/orders/:id', auth, async (req, res) => {
    res.json({ order: await getOrder(db, simulator, getAuth(res).user, req.params.id) });
  });

  // Server-sent events: the browser is told about every new status, and never has to ask.
  router.get('/orders/:id/events', auth, async (req, res) => {
    const gone = new AbortController();
    res.on('close', () => gone.abort());
    const { user } = getAuth(res);
    await sendEvents(res, followOrder(db, simulator, user, req.params.id, gone.signal));
  });

  router.post('/orders/:id/cancel', auth, async (req, res) => {
    res.json({ order: await cancelOrder(db, simulator, getAuth(res).user, req.params.id) });
  });

  return router;
}
