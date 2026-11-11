import { createRouter } from '../../common/router.ts';
import { labController as c } from './lab.controller.ts';

const r = createRouter();

// Tests master
r.get('/lab/tests', { permission: 'lab.read' }, c.listTests);
r.post('/lab/tests', { permission: 'lab.tests.manage' }, c.createTest);
r.get('/lab/tests/:id', { permission: 'lab.read' }, c.getTest);
r.patch('/lab/tests/:id', { permission: 'lab.tests.manage' }, c.updateTest);

// Orders worklist & flow
r.get('/lab/orders', { permission: 'lab.read' }, c.listOrders);
r.post('/lab/orders', { permission: 'lab.orders.create' }, c.createOrder);
r.get('/lab/orders/:id', { permission: 'lab.read' }, c.getOrder);
r.post('/lab/orders/:id/cancel', { permission: 'lab.orders.create' }, c.cancelOrder);
r.post('/lab/orders/:id/collect', { permission: 'lab.samples.collect' }, c.collectSample);
r.post('/lab/orders/:id/results', { permission: 'lab.results.enter' }, c.enterResults);
r.post('/lab/orders/:id/verify', { permission: 'lab.results.verify' }, c.verifyOrder);
r.post('/lab/orders/:id/correct', { permission: 'lab.results.verify' }, c.correctResult);

export const labRoutes = r.router;

