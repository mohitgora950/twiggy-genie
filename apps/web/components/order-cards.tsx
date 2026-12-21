import type { ReactNode } from 'react';
import { rupees } from '@/lib/client';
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

export function OrderCard({ order }: { order: Order }) {
  return (
    <Card title={`Ordered from ${order.restaurant.name}`} note={`To ${order.address.text}`}>
      <Dishes items={order.items} />
      <p className="rounded-lg bg-leaf-soft px-3 py-2 text-sm text-leaf-dark">
        {rupees(order.total)}, arriving in about {order.eta_minutes} minutes. Ask “where is my
        order?” at any time.
      </p>
    </Card>
  );
}
