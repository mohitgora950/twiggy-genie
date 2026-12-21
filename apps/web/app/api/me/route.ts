import { errorResponse, forward, readBody } from '@/lib/respond';

export async function PATCH(request: Request) {
  try {
    return await forward('/me', { method: 'PATCH', body: await readBody(request) });
  } catch (error) {
    return errorResponse(error);
  }
}
