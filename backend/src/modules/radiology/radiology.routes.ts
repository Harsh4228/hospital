import { createRouter } from '../../common/router.ts';
import { radiologyController as c } from './radiology.controller.ts';

const r = createRouter();
const read = { permission: 'radiology.read' } as const;
const order = { permission: 'radiology.orders.create' } as const;
const write = { permission: 'radiology.reports.write' } as const;
const verify = { permission: 'radiology.reports.verify' } as const;
// Scheduling and marking performed is technician work; radiologists may do it too.
const work = { anyPermission: ['radiology.reports.write', 'radiology.orders.create'] } as const;

r.get('/radiology/orders', read, c.listOrders);
r.post('/radiology/orders', order, c.createOrder);
r.get('/radiology/orders/:id', read, c.getOrder);
r.post('/radiology/orders/:id/schedule', work, c.schedule);
r.post('/radiology/orders/:id/perform', work, c.perform);
r.post('/radiology/orders/:id/cancel', order, c.cancel);
r.post('/radiology/orders/:id/report', write, c.saveReport);
r.post('/radiology/orders/:id/verify', verify, c.verify);
r.post('/radiology/orders/:id/addenda', verify, c.addAddendum);

export const radiologyRoutes = r.router;
