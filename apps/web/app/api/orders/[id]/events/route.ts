import { openEvents } from '@/lib/api';
import { readApiUrl } from '@/lib/config';
import { errorResponse, requireToken } from '@/lib/respond';

export const dynamic = 'force-dynamic';
/** The host may cut a longer stream. The browser then connects again and misses nothing. */
export const maxDuration = 300;

/** Passes the live updates of one order on to the browser, which never sees the token. */
export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    const path = `/orders/${encodeURIComponent(params.id)}/events`;
    const events = await openEvents(readApiUrl(), path, requireToken(), request.signal);
    return new Response(events, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
