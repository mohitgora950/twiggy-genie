export const ORDER_STATUSES = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const CANCELLABLE_STATUSES: OrderStatus[] = ['PLACED', 'ACCEPTED'];

interface Stage {
  status: OrderStatus;
  /** When the stage starts, as a share of the ETA. */
  at: number;
}

/** Preparing starts late enough that a slow assistant still has time to cancel. */
const NEXT_STAGE: Partial<Record<OrderStatus, Stage>> = {
  PLACED: { status: 'ACCEPTED', at: 0.1 },
  ACCEPTED: { status: 'PREPARING', at: 0.4 },
  PREPARING: { status: 'OUT_FOR_DELIVERY', at: 0.7 },
  OUT_FOR_DELIVERY: { status: 'DELIVERED', at: 1 },
};

/** Undefined once an order is delivered or cancelled. */
export function nextStage(status: OrderStatus): Stage | undefined {
  return NEXT_STAGE[status];
}
