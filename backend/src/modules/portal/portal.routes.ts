import { rateLimit } from 'express-rate-limit';
import { createRouter } from '../../common/router.ts';
import { env } from '../../config/env.ts';
import { portalController as c } from './portal.controller.ts';

const r = createRouter();
const manage = { permission: 'portal.links.manage' } as const;

// Per device, on top of the per-link lock after 5 wrong tries: against guessing across links.
const verifyLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: env.NODE_ENV === 'test' ? 1000 : 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({ code: 'TOO_MANY_REQUESTS', message: 'Too many tries from this device. Wait 15 minutes and try again.', details: null });
  },
});

r.get('/portal/links', manage, c.listLinks);
r.post('/portal/links', manage, c.createLink);
r.post('/portal/links/:id/revoke', manage, c.revokeLink);

// The patient's side: no staff login; the link and the portal cookie are checked by the service.
r.post('/public/portal/verify', 'public', verifyLimiter, c.verify);
r.get('/public/portal/me', 'public', c.me);
r.post('/public/portal/logout', 'public', c.logout);

export const portalRoutes = r.router;
