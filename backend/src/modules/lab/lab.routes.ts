import { createRouter } from '../../common/router.ts';
import { labController as c } from './lab.controller.ts';

const r = createRouter();

// Tests master
r.get('/lab/tests', { permission: 'lab.read' }, c.listTests);
r.post('/lab/tests', { permission: 'lab.tests.manage' }, c.createTest);
r.get('/lab/tests/:id', { permission: 'lab.read' }, c.getTest);
r.patch('/lab/tests/:id', { permission: 'lab.tests.manage' }, c.updateTest);

// Packages / panels
r.get('/lab/packages', { permission: 'lab.read' }, c.listPackages);
r.post('/lab/packages', { permission: 'lab.packages.manage' }, c.createPackage);
r.get('/lab/packages/:id', { permission: 'lab.read' }, c.getPackage);
r.patch('/lab/packages/:id', { permission: 'lab.packages.manage' }, c.updatePackage);

// Orders worklist & flow
r.get('/lab/orders', { permission: 'lab.read' }, c.listOrders);
r.post('/lab/orders', { permission: 'lab.orders.create' }, c.createOrder);
r.get('/lab/orders/:id', { permission: 'lab.read' }, c.getOrder);
r.post('/lab/orders/:id/cancel', { permission: 'lab.orders.create' }, c.cancelOrder);
r.post('/lab/orders/:id/collect', { permission: 'lab.samples.collect' }, c.collectSample);
r.post('/lab/orders/:id/results', { permission: 'lab.results.enter' }, c.enterResults);
r.post('/lab/orders/:id/verify', { permission: 'lab.results.verify' }, c.verifyOrder);
r.post('/lab/orders/:id/correct', { permission: 'lab.results.verify' }, c.correctResult);
r.post('/lab/orders/:id/outsource', { permission: 'lab.outsource.manage' }, c.outsourceItems);
r.post('/lab/orders/:id/outsource/receive', { permission: 'lab.outsource.manage' }, c.receiveOutsourced);

export const labRoutes = r.router;

