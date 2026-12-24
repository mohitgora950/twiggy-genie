'use client';

import { rupees } from '@/lib/client';
import type { Cart, Profile } from '@/lib/types';
import { PriceRows } from './order-cards';

interface CartPanelProps {
  cart: Cart | null;
  profile: Profile;
  /** Left out while Genie works, so both never change the cart at the same time. */
  onClear?: () => void;
  onForgetAllergens: () => void;
}

const readable = (name: string) => name.replace('_', ' ');

export function CartPanel({ cart, profile, onClear, onForgetAllergens }: CartPanelProps) {
  const fromChat = (cart?.allergens_checked ?? []).filter(
    (name) => !profile.allergens.includes(name),
  );
  return (
    <div className="space-y-4">
      {!cart || cart.items.length === 0 ? (
        <p className="text-quiet">Nothing here yet. Dishes appear as Genie adds them.</p>
      ) : (
        <>
          <p>
            <span className="font-semibold">{cart.restaurant?.name}</span>
            {cart.eta_minutes !== null && (
              <span className="block text-sm text-quiet">About {cart.eta_minutes} minutes</span>
            )}
          </p>
          <ul className="space-y-2.5">
            {cart.items.map((item) => (
              <li key={item.dish_id} className="flex justify-between gap-3">
                <span>
                  <span className="font-semibold tabular-nums">{item.quantity} ×</span> {item.name}
                  {item.blocked_reasons.length > 0 && (
                    <span className="block text-sm text-chilli">
                      {item.blocked_reasons.join(', ')}
                    </span>
                  )}
                </span>
                <span className="tabular-nums">{rupees(item.line_total)}</span>
              </li>
            ))}
          </ul>
          <PriceRows price={cart} />
          {onClear && (
            <button type="button" className="text-sm font-semibold underline" onClick={onClear}>
              Empty the cart
            </button>
          )}
          {cart.budget_exceeded && profile.default_budget !== null && (
            <p className="rounded-lg bg-marigold-soft px-3 py-2 text-sm text-marigold">
              Above your usual budget of {rupees(profile.default_budget)}.
            </p>
          )}
        </>
      )}
      {fromChat.length > 0 && (
        <p className="rounded-lg bg-leaf-soft px-3 py-2 text-sm text-leaf-dark">
          Also avoiding {fromChat.map(readable).join(', ')}, because you said so in the chat.{' '}
          <button type="button" className="font-semibold underline" onClick={onForgetAllergens}>
            Stop avoiding
          </button>
        </p>
      )}
    </div>
  );
}
