import { callApi } from '@/lib/api';
import { readApiUrl } from '@/lib/config';
import { forgetToken, readToken } from '@/lib/session';

export async function POST() {
  const token = readToken();
  forgetToken();
  if (token) {
    // The browser is logged out either way. Without the API the token simply expires.
    await callApi(readApiUrl(), '/auth/logout', { method: 'POST', token }).catch(() => undefined);
  }
  return Response.json({ ok: true });
}
