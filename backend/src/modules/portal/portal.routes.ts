import { rateLimit } from 'express-rate-limit';
import { createRouter } from '../../common/router.ts';
import { env } from '../../config/env.ts';
import { portalController as c } from './portal.controller.ts';
import { portalExtrasController as x } from './portal-extras.controller.ts';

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

// Staff: approve family links, read patient feedback.
const approve = { permission: 'portal.links.approve' } as const;
r.get('/portal/family-links', approve, x.listFamilyLinks);
r.post('/portal/family-links/:id/approve', approve, x.approveFamilyLink);
r.post('/portal/family-links/:id/reject', approve, x.rejectFamilyLink);
r.post('/portal/family-links/:id/revoke', approve, x.revokeFamilyLink);
r.get('/portal/feedback', { permission: 'portal.feedback.read' }, x.listFeedback);

// The patient's side (portal cookie, checked by the service). Optional ?patientId= reads an
// approved family member's records.
r.get('/public/portal/departments', 'public', x.departments);
r.get('/public/portal/doctors', 'public', x.doctors);
r.get('/public/portal/slots', 'public', x.slots);
r.get('/public/portal/bookings', 'public', x.bookings);
r.post('/public/portal/bookings', 'public', x.book);
r.post('/public/portal/bookings/:id/cancel', 'public', x.cancelBooking);
r.get('/public/portal/lab-reports', 'public', x.labReports);
r.get('/public/portal/lab-reports/:id', 'public', x.labReport);
r.get('/public/portal/prescriptions', 'public', x.prescriptions);
r.get('/public/portal/discharge-summaries', 'public', x.dischargeSummaries);
r.post('/public/portal/feedback', 'public', x.sendFeedback);
r.get('/public/portal/family', 'public', x.family);
r.post('/public/portal/family', 'public', x.requestFamily);

export const portalRoutes = r.router;
