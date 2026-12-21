import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import type { Allergen } from '../domain/allergens.js';
import type { City } from '../domain/cities.js';
import { ORDER_STATUSES } from '../domain/order-status.js';
import { DIETS } from '../domain/profile.js';

export const dietEnum = pgEnum('diet', DIETS);
export const vegTypeEnum = pgEnum('veg_type', ['veg', 'egg', 'nonveg']);
export const tokenKindEnum = pgEnum('token_kind', ['web', 'mcp']);
export const orderStatusEnum = pgEnum('order_status', ORDER_STATUSES);

export interface Address {
  text: string;
  lat: number;
  lng: number;
}

export interface OrderItem {
  dish_id: string;
  name: string;
  price: number;
  quantity: number;
}

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** Always stored in lower case. */
  email: text('email').notNull().unique(),
  /** Null for eval users, who can only use their token. */
  passwordHash: text('password_hash'),
  name: text('name').notNull(),
  diet: dietEnum('diet').notNull(),
  /** Allergens the dataset records. */
  allergens: text('allergens').array().$type<Allergen[]>().notNull(),
  /** Allergens we cannot check, in the user's own words. */
  untrackedAllergens: text('untracked_allergens')
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  defaultBudget: integer('default_budget'),
  city: text('city').$type<City>().notNull(),
  addressText: text('address_text').notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const apiTokens = pgTable(
  'api_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** SHA-256 of the token. The token itself is never stored. */
    tokenHash: text('token_hash').notNull().unique(),
    kind: tokenKindEnum('kind').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('api_tokens_user_id_idx').on(t.userId)],
);

export const restaurants = pgTable(
  'restaurants',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    city: text('city').$type<City>().notNull(),
    cuisine: text('cuisine').notNull(),
    /** Untrusted: some rows contain prompt injections. */
    description: text('description').notNull(),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    rating: doublePrecision('rating').notNull(),
    openHours: text('open_hours').notNull(),
    isOpen: boolean('is_open').notNull(),
    priceBand: integer('price_band').notNull(),
  },
  (t) => [index('restaurants_city_idx').on(t.city)],
);

export const dishes = pgTable(
  'dishes',
  {
    id: text('id').primaryKey(),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id),
    name: text('name').notNull(),
    vegType: vegTypeEnum('veg_type').notNull(),
    jainFriendly: boolean('jain_friendly').notNull(),
    spiceLevel: integer('spice_level').notNull(),
    allergens: text('allergens').array().$type<Allergen[]>().notNull(),
    price: integer('price').notNull(),
    prepMinutes: integer('prep_minutes').notNull(),
    rating: doublePrecision('rating').notNull(),
  },
  (t) => [index('dishes_restaurant_id_idx').on(t.restaurantId)],
);

export const carts = pgTable('carts', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  /** Null while the cart is empty. */
  restaurantId: text('restaurant_id').references(() => restaurants.id),
  /** Allergens mentioned in chat, on top of the ones in the profile. */
  extraAllergens: text('extra_allergens')
    .array()
    .$type<Allergen[]>()
    .notNull()
    .default(sql`'{}'::text[]`),
  untrackedAllergens: text('untracked_allergens')
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
});

export const cartItems = pgTable(
  'cart_items',
  {
    cartId: uuid('cart_id')
      .notNull()
      .references(() => carts.id, { onDelete: 'cascade' }),
    dishId: text('dish_id')
      .notNull()
      .references(() => dishes.id),
    quantity: integer('qty').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.cartId, t.dishId] }),
    check('cart_items_qty_check', sql`${t.quantity} between 1 and 20`),
  ],
);

export const confirmations = pgTable(
  'confirmations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    cartSnapshotHash: text('cart_snapshot_hash').notNull(),
    /** The address shown in the preview, which the order must use. */
    address: jsonb('address').$type<Address>().notNull(),
    total: integer('total').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
  },
  (t) => [index('confirmations_user_id_idx').on(t.userId)],
);

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id),
    /** Copied when the order is placed, so later menu changes do not alter it. */
    items: jsonb('items').$type<OrderItem[]>().notNull(),
    foodTotal: integer('food_total').notNull(),
    deliveryFee: integer('delivery_fee').notNull(),
    tax: integer('tax').notNull(),
    total: integer('total').notNull(),
    address: jsonb('address').$type<Address>().notNull(),
    status: orderStatusEnum('status').notNull().default('PLACED'),
    etaMinutes: integer('eta_minutes').notNull(),
    placedAt: timestamp('placed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('orders_user_id_idx').on(t.userId)],
);

/** How many chat messages a user sent on one day. */
export const chatUsage = pgTable(
  'chat_usage',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The calendar day in India. */
    day: date('day').notNull(),
    messages: integer('messages').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

/** One row per status change: the order's history. */
export const orderEvents = pgTable(
  'order_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    status: orderStatusEnum('status').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('order_events_order_id_idx').on(t.orderId)],
);
