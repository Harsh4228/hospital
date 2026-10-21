import type { RequestHandler } from 'express';
import { ACCESS_COOKIE } from './cookies.ts';
import { loadSessionUser } from './session-cache.ts';
import { verifyAccessToken } from './tokens.ts';

// Identifies the caller from a Bearer token (mobile, scripts) or the access cookie (web app).
// It never rejects: routes decide what they need through their access rule.
export const authenticate: RequestHandler = async (req, _res, next) => {
  const header = req.header('authorization');
  const token = header?.startsWith('Bearer ') ? header.slice(7) : (req.cookies?.[ACCESS_COOKIE] as string | undefined);
  const userId = token ? verifyAccessToken(token) : null;
  if (userId) req.ctx.user = await loadSessionUser(userId);
  next();
};
