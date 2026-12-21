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
    throw new ApiError(
      503,
      'API_UNAVAILABLE',
      'Twiggy is not reachable right now. Try again soon.',
    );
  }
  if (response.ok) return answer as T;
  const error = (answer as { error?: { code?: string; message?: string } } | null)?.error;
  throw new ApiError(
    response.status,
    error?.code ?? 'API_ERROR',
    error?.message ?? 'Something went wrong. Try again.',
  );
}
