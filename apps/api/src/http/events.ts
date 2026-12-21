import type { Response } from 'express';
import { logError } from './errors.js';

/** Proxies close a connection that stays silent for too long. */
const HEARTBEAT_MS = 25_000;

/**
 * Sends each value as a server-sent event. A failure before the first one is a normal error
 * answer. After that the stream just ends, and the browser connects again by itself.
 */
export async function sendEvents(res: Response, values: AsyncGenerator<unknown>): Promise<void> {
  let next = await values.next();
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no',
  });
  const heartbeat = setInterval(() => res.write(': still here\n\n'), HEARTBEAT_MS);
  try {
    while (!next.done) {
      res.write(`data: ${JSON.stringify(next.value)}\n\n`);
      next = await values.next();
    }
  } catch (error) {
    logError(error);
  } finally {
    clearInterval(heartbeat);
    res.end();
  }
}
