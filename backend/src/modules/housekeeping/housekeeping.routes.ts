import { createRouter } from '../../common/router.ts';
import { housekeepingController as c } from './housekeeping.controller.ts';

const r = createRouter();
const read = { permission: 'housekeeping.read' } as const;
const manage = { permission: 'housekeeping.manage' } as const;

r.get('/housekeeping/board', read, c.board);
r.get('/housekeeping/requests', read, c.listRequests);
// Nurses and the front desk raise requests; housekeeping raises them too.
r.post('/housekeeping/requests', { anyPermission: ['housekeeping.request', 'housekeeping.manage'] }, c.createRequest);
r.get('/housekeeping/requests/:id', read, c.getRequest);
r.post('/housekeeping/requests/:id/assign', manage, c.assign);
r.post('/housekeeping/requests/:id/start', manage, c.start);
r.post('/housekeeping/requests/:id/done', manage, c.markDone);
r.post('/housekeeping/requests/:id/verify', manage, c.verify);
r.post('/housekeeping/requests/:id/cancel', { anyPermission: ['housekeeping.request', 'housekeeping.manage'] }, c.cancel);

r.get('/housekeeping/checklists', read, c.listChecklists);
r.put('/housekeeping/checklists/:type', manage, c.setChecklist);

export const housekeepingRoutes = r.router;
