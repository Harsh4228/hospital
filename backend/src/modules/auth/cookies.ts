import type { CookieOptions, Response } from 'express';
import { env } from '../../config/env.ts';

export const ACCESS_COOKIE = 'hs_access';
export const REFRESH_COOKIE = 'hs_refresh';
// Not a secret: only tells the web app's proxy that a session exists, so it can send
// logged-out visitors to /login before rendering. The API never trusts it.
export const SESSION_HINT_COOKIE = 'hs_session';

const REFRESH_PATH = '/api/v1/auth';

const base: CookieOptions = { httpOnly: true, secure: env.COOKIE_SECURE, sameSite: 'strict' };

export function setAuthCookies(res: Response, tokens: { accessToken: string; refreshToken: string; sessionExpiresAt: Date }) {
  const refreshMaxAge = tokens.sessionExpiresAt.getTime() - Date.now();
  res.cookie(ACCESS_COOKIE, tokens.accessToken, { ...base, path: '/api', maxAge: env.ACCESS_TOKEN_TTL_MINUTES * 60_000 });
  res.cookie(REFRESH_COOKIE, tokens.refreshToken, { ...base, path: REFRESH_PATH, maxAge: refreshMaxAge });
  res.cookie(SESSION_HINT_COOKIE, '1', { ...base, httpOnly: false, path: '/', maxAge: refreshMaxAge });
}

export function clearAuthCookies(res: Response) {
  res.clearCookie(ACCESS_COOKIE, { ...base, path: '/api' });
  res.clearCookie(REFRESH_COOKIE, { ...base, path: REFRESH_PATH });
  res.clearCookie(SESSION_HINT_COOKIE, { ...base, httpOnly: false, path: '/' });
}
