'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { rupees } from '@/lib/client';
import { isOver, listenToOrder, STAGES } from '@/lib/live-order';
import type { Item, Order, Preview } from '@/lib/types';

interface Priced {
  food_total: number;
  delivery_fee: number;
  tax: number;
  total: number;
}

export function PriceRows({ price }: { price: Priced }) {
  const rows = [
    ['Food', price.food_total],
    ['Delivery', price.delivery_fee],
    ['Tax', price.tax],
  ] as const;
  return (
    <dl className="text-sm tabular-nums">
      {rows.map(([label, amount]) => (
        <div key={label} className="flex justify-between text-quiet">
          <dt>{label}</dt>
          <dd>{rupees(amount)}</dd>
        </div>
      ))}
      <div className="mt-1.5 flex justify-between border-t border-line pt-1.5 text-base font-bold">
        <dt>Total</dt>
        <dd>{rupees(price.total)}</dd>
      </div>
    </dl>
  );
}

function Dishes({ items }: { items: Item[] }) {
  return (
    <ul className="space-y-1">
      {items.map((item) => (
        <li key={item.dish_id} className="flex justify-between gap-4">
          <span>
            {item.quantity} × {item.name}
          </span>
          <span className="tabular-nums">{rupees(item.price * item.quantity)}</span>
        </li>
      ))}
    </ul>
  );
}

function Card({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <section className="card max-w-md space-y-3 p-4">
      <header>
        <h3 className="font-bold">{title}</h3>
        <p className="text-sm text-quiet">{note}</p>
      </header>
      {children}
    </section>
  );
}

export function PreviewCard({ preview }: { preview: Preview }) {
  const time = preview.eta_minutes === null ? '' : `, in about ${preview.eta_minutes} minutes`;
  return (
    <Card
      title={preview.restaurant?.name ?? 'Your order'}
      note={`To ${preview.address.text}${time}`}
    >
      <Dishes items={preview.items} />
      <PriceRows price={preview} />
      {preview.budget_exceeded && (
        <p className="rounded-lg bg-marigold-soft px-3 py-2 text-sm text-marigold">
          This is above your usual budget.
        </p>
      )}
    </Card>
  );
}

const clock = (time: string) =>
  new Date(time).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

/** The stages of the delivery, each with the time it started. */
function Progress({ order }: { order: Order }) {
  const times = new Map((order.history ?? []).map(({ status, at }) => [status, at]));
  const cancelled = order.status === 'CANCELLED';
  const now = STAGES.find(([status]) => status === order.status)?.[1] ?? 'Cancelled';
  const cancelledAt = times.get('CANCELLED');
  return (
    <div className="rounded-lg bg-leaf-soft px-3 py-2.5 text-sm text-leaf-dark">
      <p role="status" className="font-semibold">
        {now}
        {cancelledAt && ` at ${clock(cancelledAt)}`}
      </p>
      {!cancelled && (
        <ol className="mt-2 space-y-1">
          {STAGES.map(([status, label]) => {
            const at = times.get(status);
            return (
              <li key={status} className={`flex items-center gap-2 ${at ? '' : 'opacity-60'}`}>
                <span
                  aria-hidden="true"
                  className={`size-2.5 rounded-full border border-leaf ${at ? 'bg-leaf' : ''} ${
                    status === order.status && !isOver(order) ? 'motion-safe:animate-pulse' : ''
                  }`}
                />
                <span className="flex-1">{label}</span>
                {at && <span className="tabular-nums">{clock(at)}</span>}
              </li>
            );
          })}
        </ol>
      )}
      {!isOver(order) && order.simulated_arrival_at && (
        <p className="mt-2">
          Arrives at about {clock(order.simulated_arrival_at)}. This demo delivers faster than real
          life.
        </p>
      )}
    </div>
  );
}

/** Stays up to date by itself: the server pushes every new status into this card. */
export function OrderCard({ order: placed }: { order: Order }) {
  const [order, setOrder] = useState(placed);
  useEffect(() => listenToOrder(placed.id, setOrder), [placed.id]);
  return (
    <Card title={`Ordered from ${order.restaurant.name}`} note={`To ${order.address.text}`}>
      <Dishes items={order.items} />
      <p className="flex justify-between border-t border-line pt-1.5 font-bold tabular-nums">
        <span>Total</span>
        <span>{rupees(order.total)}</span>
      </p>
      <Progress order={order} />
    </Card>
  );
}
