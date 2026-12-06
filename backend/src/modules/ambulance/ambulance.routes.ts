import { createRouter } from '../../common/router.ts';
import { ambulanceController as c } from './ambulance.controller.ts';

const r = createRouter();
const read = { permission: 'ambulance.read' } as const;
const manage = { permission: 'ambulance.manage' } as const;
const fleet = { permission: 'ambulance.fleet.manage' } as const;

r.get('/ambulance/board', read, c.board);

r.get('/ambulance/vehicles', read, c.listVehicles);
r.post('/ambulance/vehicles', fleet, c.createVehicle);
r.patch('/ambulance/vehicles/:id', fleet, c.updateVehicle);

r.get('/ambulance/crew', read, c.listCrew);
r.post('/ambulance/crew', fleet, c.createCrew);
r.patch('/ambulance/crew/:id', fleet, c.updateCrew);

r.get('/ambulance/trips', read, c.listTrips);
r.post('/ambulance/trips', manage, c.createTrip);
r.get('/ambulance/trips/:id', read, c.getTrip);
r.post('/ambulance/trips/:id/dispatch', manage, c.dispatch);
r.post('/ambulance/trips/:id/pickup', manage, c.pickup);
r.post('/ambulance/trips/:id/complete', manage, c.complete);
r.post('/ambulance/trips/:id/cancel', manage, c.cancel);
r.post('/ambulance/trips/:id/location', manage, c.updateLocation);

export const ambulanceRoutes = r.router;
