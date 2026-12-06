import { createRouter } from '../../common/router.ts';
import { appointmentsController as c } from './appointments.controller.ts';

const r = createRouter();
const read = { permission: 'appointments.read' } as const;

r.get('/appointments/doctors', read, c.doctors);
r.get('/appointments/slots', read, c.slots);
// The waiting-room TV: its own permission, so a display login can open nothing else.
r.get('/appointments/queue-board', { anyPermission: ['appointments.queue.display', 'appointments.read'] }, c.queueBoard);
r.post('/appointments/call-next', { permission: 'appointments.consult' }, c.callNext);
r.get('/appointments', read, c.list);
r.post('/appointments', { permission: 'appointments.book' }, c.book);
r.get('/appointments/:id', read, c.get);
// Front desk checks in, cancels, marks no-shows; the doctor calls in and completes (the service
// checks which permission each change needs).
r.post('/appointments/:id/status', { anyPermission: ['appointments.book', 'appointments.consult'] }, c.changeStatus);
r.post('/appointments/:id/reschedule', { permission: 'appointments.book' }, c.reschedule);
r.post('/appointments/:id/remind', { permission: 'appointments.book' }, c.remind);
r.put('/appointments/:id/video-link', { anyPermission: ['appointments.book', 'appointments.consult'] }, c.setVideoLink);

export const appointmentsRoutes = r.router;
