import { cookies } from 'next/headers';
import { ApiError, callApi } from './api';
import { readApiUrl } from './config';
import type { Profile } from './types';

const COOKIE = 'twiggy_token';
const WEEK = 7 * 24 * 60 * 60;

/** The token stays in a cookie that scripts in the browser cannot read. */
export function saveToken(token: string): void {
  cookies().set(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: WEEK,
  });
}

export function readToken(): string | undefined {
  return cookies().get(COOKIE)?.value;
}

export function forgetToken(): void {
  cookies().delete(COOKIE);
}

/** The logged-in user, or null if the login is missing or has expired. */
export async function readProfile(): Promise<Profile | null> {
  const token = readToken();
  if (!token) return null;
  try {
    return (await callApi<{ user: Profile }>(readApiUrl(), '/me', { token })).user;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}
