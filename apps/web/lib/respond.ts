import { ApiError, callApi, type ApiRequest } from './api';
import { readApiUrl } from './config';
import { forgetToken, readToken } from './session';

export function errorResponse(error: unknown): Response {
  const known =
    error instanceof ApiError
      ? error
      : new ApiError(500, 'INTERNAL_ERROR', 'Something went wrong on our side. Please try again.');
  if (known !== error) console.error(error instanceof Error ? error.stack : 'Unknown error');
  if (known.status === 401 && readToken()) forgetToken();
  const { status, code, message } = known;
  return Response.json({ error: { code, message } }, { status });
}

export function requireToken(): string {
  const token = readToken();
  if (!token) throw new ApiError(401, 'UNAUTHORIZED', 'Please log in first.');
  return token;
}

export async function readBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ApiError(400, 'INVALID_INPUT', 'The request is not valid JSON.');
  }
}

/** Passes one call on to the API as the logged-in user. */
export async function forward(path: string, request: Omit<ApiRequest, 'token'> = {}) {
  try {
    return Response.json(await callApi(readApiUrl(), path, { ...request, token: requireToken() }));
  } catch (error) {
    return errorResponse(error);
  }
}
