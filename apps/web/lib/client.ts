const FALLBACK = 'Something went wrong. Please try again.';
const OFFLINE = 'You seem to be offline. Check your connection and try again.';

function parseError(body: string): { code?: unknown; message?: unknown } | undefined {
  return (JSON.parse(body) as { error?: { code?: unknown; message?: unknown } }).error;
}

/** Reads our {"error":{"message"}} form, wherever it comes from. */
export function readError(body: string): string {
  try {
    const message = parseError(body)?.message;
    return typeof message === 'string' ? message : FALLBACK;
  } catch {
    // Genie's own messages arrive as plain text. A page of HTML does not help anyone.
    return body && body.length < 200 && !body.includes('<') ? body : FALLBACK;
  }
}

/** What to show when a chat message failed. Browsers report a lost connection as a TypeError. */
export function chatError(error: Error): string {
  return error instanceof TypeError ? OFFLINE : readError(error.message);
}

/** The user has no messages left today, so trying again cannot help. */
export function isChatLimit(error: Error): boolean {
  try {
    return parseError(error.message)?.code === 'CHAT_LIMIT_REACHED';
  } catch {
    return false;
  }
}

/** Calls one of our own routes from the browser. Throws an error with a readable message. */
export async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error(OFFLINE);
  }
  const text = await response.text();
  if (response.status === 401 && !path.startsWith('/api/auth')) window.location.assign('/login');
  if (!response.ok) throw new Error(readError(text));
  return JSON.parse(text) as T;
}

export const rupees = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;
