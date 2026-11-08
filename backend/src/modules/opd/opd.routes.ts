import { createRouter } from '../../common/router.ts';
import { opdController as c } from './opd.controller.ts';

const r = createRouter();
const consult = { permission: 'opd.consult' } as const;

// The list has no clinical fields, so front desk and billing staff can use it.
r.get('/opd/visits', { permission: 'opd.visits.list' }, c.list);
r.post('/opd/visits', consult, c.start);
r.get('/opd/visits/:id', { permission: 'opd.read' }, c.get);
r.patch('/opd/visits/:id', consult, c.save);
r.post('/opd/visits/:id/complete', consult, c.complete);
r.post('/opd/visits/:id/bill', { permission: 'opd.visits.bill' }, c.makeBill);

export const opdRoutes = r.router;
