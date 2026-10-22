import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { unauthorized } from './errors.ts';

export interface AuthUser {
  id: string;
  name: string;
  hospitalId: string;
  branchId: string;
  roleIds: string[];
  permissions: ReadonlySet<string>;
  // Set for new accounts and after an admin reset: only the password change is allowed.
  mustChangePassword: boolean;
}

export interface RequestContext {
  requestId: string;
  ip: string | null;
  userAgent: string | null;
  user: AuthUser | null;
  // The login session (refresh token family) the access token belongs to.
  sessionId: string | null;
}

// Passed to services for any action taken by a logged-in user.
export interface AuthedContext extends RequestContext {
  user: AuthUser;
}

declare module 'express-serve-static-core' {
  interface Request {
    ctx: RequestContext;
  }
}

// For handlers behind an authenticated route: narrows the context to one with a user.
export function authed(ctx: RequestContext): AuthedContext {
  if (!ctx.user) throw unauthorized();
  return ctx as AuthedContext;
}

export function requestContext(req: Request, res: Response, next: NextFunction) {
  const incoming = req.header('x-request-id');
  const requestId = incoming && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
  res.setHeader('x-request-id', requestId);
  req.ctx = {
    requestId,
    ip: req.ip ?? null,
    userAgent: req.header('user-agent')?.slice(0, 512) ?? null,
    user: null,
    sessionId: null,
  };
  next();
}
