import { createRouter } from '../../common/router.ts';
import { frontdeskController as c } from './frontdesk.controller.ts';

const r = createRouter();
const enquiry = { permission: 'frontdesk.enquiry.read' } as const;
// Visitor and attendant passes share one table; either permission can see the list.
const passes = { anyPermission: ['frontdesk.visitors.manage', 'frontdesk.attendants.manage'] } as const;

r.get('/frontdesk/summary', enquiry, c.summary);
r.get('/frontdesk/beds', enquiry, c.beds);
r.get('/frontdesk/doctors', enquiry, c.doctors);
r.get('/frontdesk/patient-location', enquiry, c.patientLocation);

r.get('/frontdesk/passes', passes, c.listPasses);
r.post('/frontdesk/passes', passes, c.issuePass);
r.get('/frontdesk/passes/:id', passes, c.getPass);
r.post('/frontdesk/passes/:id/check-in', passes, c.checkIn);
r.post('/frontdesk/passes/:id/check-out', passes, c.checkOut);
r.post('/frontdesk/passes/:id/cancel', passes, c.cancel);

export const frontdeskRoutes = r.router;
