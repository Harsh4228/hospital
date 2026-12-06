import { createRouter } from '../../common/router.ts';
import { notificationsController as c } from './notifications.controller.ts';

// Every logged-in user has notifications; the service only ever touches the caller's own.
const r = createRouter();

r.get('/notifications', 'authenticated', c.list);
r.get('/notifications/unread-count', 'authenticated', c.counts);
r.post('/notifications/read-all', 'authenticated', c.markAllRead);
r.post('/notifications/:id/read', 'authenticated', c.markRead);
r.post('/notifications/:id/acknowledge', 'authenticated', c.acknowledge);

// Messages to patients (the outbox). Separate permission: they carry phone numbers.
r.get('/notifications/outbound', { permission: 'notifications.outbound.read' }, c.listOutbound);
r.post('/notifications/outbound/:id/resend', { permission: 'notifications.outbound.read' }, c.resendOutbound);

export const notificationsRoutes = r.router;
