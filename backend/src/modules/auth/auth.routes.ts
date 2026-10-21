import { rateLimit } from 'express-rate-limit';
import { env } from '../../config/env.ts';
import { createRouter } from '../../common/router.ts';
import { authController as c } from './auth.controller.ts';

const r = createRouter();

// Per-IP limit on top of the per-account lockout, against password guessing across many accounts.
const loginLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: env.NODE_ENV === 'test' ? 1000 : 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({ code: 'TOO_MANY_REQUESTS', message: 'Too many login attempts from this device. Wait 15 minutes and try again.', details: null });
  },
});

r.post('/auth/login', 'public', loginLimiter, c.login);
r.post('/auth/refresh', 'public', c.refresh);
r.post('/auth/logout', 'public', c.logout);
r.get('/auth/me', 'session', c.me);
r.post('/auth/change-password', 'session', c.changePassword);

r.get('/users', { permission: 'users.read' }, c.listUsers);
r.post('/users', { permission: 'users.create' }, c.createUser);
r.get('/users/:id', { permission: 'users.read' }, c.getUser);
// Activation changes also need users.deactivate; the service checks that.
r.patch('/users/:id', { anyPermission: ['users.update', 'users.deactivate'] }, c.updateUser);
r.post('/users/:id/reset-password', { permission: 'users.reset_password' }, c.resetPassword);

r.get('/roles', { permission: 'roles.read' }, c.listRoles);
r.get('/permissions', { permission: 'roles.read' }, c.listPermissions);
r.put('/roles/:id/permissions', { permission: 'roles.update' }, c.updateRolePermissions);

export const authRoutes = r.router;
