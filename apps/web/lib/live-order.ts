import type { Order } from './types';

/** The parts of EventSource that are used, so tests can bring their own. */
type Source = Pick<EventSource, 'onmessage' | 'onerror' | 'readyState' | 'close'>;

const CLOSED = 2;
const MAX_RETRIES = 5;
const RETRY_MS = 5_000;

export const STAGES = [
  ['PLACED', 'Order placed'],
  ['ACCEPTED', 'Accepted by the restaurant'],
  ['PREPARING', 'Being cooked'],
  ['OUT_FOR_DELIVERY', 'On its way to you'],
  ['DELIVERED', 'Delivered'],
] as const;

export function isOver({ status }: Pick<Order, 'status'>): boolean {
  return status === 'DELIVERED' || status === 'CANCELLED';
}

/**
 * Listens to one order until it is delivered or cancelled. The server pushes every change,
 * and the full order each time, so nothing is lost when a connection breaks.
 */
export function listenToOrder(
  id: string,
  onChange: (order: Order) => void,
  open: (url: string) => Source = (url) => new EventSource(url),
): () => void {
  let source: Source | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  const stop = () => {
    clearTimeout(timer);
    source?.close();
  };
  const connect = () => {
    const current = open(`/api/orders/${encodeURIComponent(id)}/events`);
    source = current;
    current.onmessage = ({ data }: MessageEvent<string>) => {
      failures = 0;
      const order = JSON.parse(data) as Order;
      if (isOver(order)) stop();
      onChange(order);
    };
    current.onerror = () => {
      // After a lost connection the browser tries again by itself, but not after a refusal.
      if (current.readyState === CLOSED && ++failures <= MAX_RETRIES) {
        timer = setTimeout(connect, RETRY_MS * failures);
      }
    };
  };
  connect();
  return stop;
}
