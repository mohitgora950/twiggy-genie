import { callApi } from '@/lib/api';
import { readApiUrl } from '@/lib/config';
import { errorResponse, readBody } from '@/lib/respond';
import { saveToken } from '@/lib/session';

export async function POST(request: Request) {
  try {
    const body = await readBody(request);
    const { token } = await callApi<{ token: string }>(readApiUrl(), '/auth/signup', {
      method: 'POST',
      body,
    });
    saveToken(token);
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
