/** An error from the Twiggy API, or a failure to reach it. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const TIMEOUT_MS = 20_000;

const unavailable = () =>
  new ApiError(503, 'API_UNAVAILABLE', 'Twiggy is not reachable right now. Try again soon.');

export interface ApiRequest {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  token?: string;
  body?: unknown;
}

/** Calls the Twiggy REST API. Returns null for an empty answer. */
export async function callApi<T>(
  apiUrl: string,
  path: string,
  { method = 'GET', token, body }: ApiRequest = {},
): Promise<T> {
  let response: Response;
  let answer: unknown;
  try {
    response = await fetch(new URL(`/api${path}`, apiUrl), {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });
    const text = await response.text();
    answer = text === '' ? null : JSON.parse(text);
  } catch {
    throw unavailable();
  }
  if (response.ok) return answer as T;
  throw refusal(response.status, answer);
}

function refusal(status: number, answer: unknown): ApiError {
  const error = (answer as { error?: { code?: string; message?: string } } | null)?.error;
  return new ApiError(
    status,
    error?.code ?? 'API_ERROR',
    error?.message ?? 'Something went wrong. Try again.',
  );
}

/** Opens a stream of server-sent events. Only the start has a time limit, not the stream. */
export async function openEvents(
  apiUrl: string,
  path: string,
  token: string,
  signal: AbortSignal,
): Promise<ReadableStream<Uint8Array>> {
  const slow = new AbortController();
  const timer = setTimeout(() => slow.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(new URL(`/api${path}`, apiUrl), {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.any([signal, slow.signal]),
      cache: 'no-store',
    });
    if (response.ok && response.body) return response.body;
    throw refusal(response.status, await response.json().catch(() => null));
  } catch (error) {
    throw error instanceof ApiError ? error : unavailable();
  } finally {
    clearTimeout(timer);
  }
}
