import { createRouter } from '../../common/router.ts';
import { dietController as c } from './diet.controller.ts';

const r = createRouter();
const read = { permission: 'diet.read' } as const;

r.get('/diet/types', read, c.listTypes);
r.post('/diet/types', { permission: 'diet.masters.manage' }, c.createType);
r.patch('/diet/types/:id', { permission: 'diet.masters.manage' }, c.updateType);

r.get('/diet/admissions/:admissionId', read, c.admissionDiet);
r.post('/diet/admissions/:admissionId/orders', { permission: 'diet.orders.manage' }, c.createOrder);
r.post('/diet/orders/:id/stop', { permission: 'diet.orders.manage' }, c.stopOrder);

r.get('/diet/kitchen', read, c.kitchen);
r.post('/diet/kitchen/served', { permission: 'diet.kitchen.manage' }, c.markServed);

export const dietRoutes = r.router;
