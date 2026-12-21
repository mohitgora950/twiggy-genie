import { callApi } from '@/lib/api';
import { readApiUrl } from '@/lib/config';
import { errorResponse } from '@/lib/respond';
import { saveToken } from '@/lib/session';

const GUEST = { diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 };

/** Every guest gets their own new user, so two visitors never share a cart. */
export async function POST() {
  try {
    const { token } = await callApi<{ token: string }>(readApiUrl(), '/eval/token', {
      method: 'POST',
      body: GUEST,
    });
    saveToken(token);
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
