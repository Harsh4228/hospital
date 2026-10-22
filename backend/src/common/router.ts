import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import type { Permission } from '../modules/auth/permissions.ts';
import { AppError, forbidden, unauthorized } from './errors.ts';
import { idempotency } from './idempotency.ts';

// Every route states who may call it. There is no default: a route without an access rule
// does not compile, which is how endpoints deny by default.
//   'public'        anyone
//   'session'       any logged-in user, even one who must still change their password
//   'authenticated' any logged-in user with a usable password
//   { permission }  a logged-in user whose role has the permission
export type Access =
  | 'public'
  | 'session'
  | 'authenticated'
  | { permission: Permission }
  | { anyPermission: readonly Permission[] };

const requireSession: RequestHandler = (req, _res, next) => {
  next(req.ctx.user ? undefined : unauthorized());
};

const requireUsablePassword: RequestHandler = (req, _res, next) => {
  next(
    req.ctx.user?.mustChangePassword
      ? new AppError(403, 'PASSWORD_CHANGE_REQUIRED', 'Change your temporary password to continue.')
      : undefined,
  );
};

function guard(access: Access): RequestHandler[] {
  if (access === 'public') return [];
  if (access === 'session') return [requireSession];
  if (access === 'authenticated') return [requireSession, requireUsablePassword];
  const required = 'permission' in access ? [access.permission] : access.anyPermission;
  const requirePermission = (req: Request, _res: Response, next: NextFunction) => {
    const granted = req.ctx.user?.permissions;
    next(granted && required.some((p) => granted.has(p)) ? undefined : forbidden());
  };
  return [requireSession, requireUsablePassword, requirePermission];
}

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

// Every route and its access rule, as registered. Tests walk it to check that each route denies
// without its permission and is documented in openapi.yaml.
export const routeTable: { method: Method; path: string; access: Access }[] = [];
type AddRoute = (path: string, access: Access, ...handlers: RequestHandler[]) => void;

export interface GuardedRouter {
  router: Router;
  get: AddRoute;
  post: AddRoute;
  put: AddRoute;
  patch: AddRoute;
  delete: AddRoute;
}

export function createRouter(): GuardedRouter {
  const router = Router();
  const add =
    (method: Method): AddRoute =>
    (path, access, ...handlers) => {
      routeTable.push({ method, path, access });
      // Logged-in POSTs honour an Idempotency-Key header (see idempotency.ts).
      const extra = method === 'post' && access !== 'public' ? [idempotency] : [];
      router[method](path, ...guard(access), ...extra, ...handlers);
    };
  return {
    router,
    get: add('get'),
    post: add('post'),
    put: add('put'),
    patch: add('patch'),
    delete: add('delete'),
  };
}
