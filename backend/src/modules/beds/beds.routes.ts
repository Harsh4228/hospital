import { createRouter } from '../../common/router.ts';
import { bedsController as c } from './beds.controller.ts';

const r = createRouter();

const read = { permission: 'beds.read' } as const;
const manage = { permission: 'beds.manage' } as const;
const statusUpdate = { permission: 'beds.status.update' } as const;

// Specific paths before /:id parameter paths
r.get('/beds/wards', read, c.listWards);
r.post('/beds/wards', manage, c.createWard);
r.patch('/beds/wards/:id', manage, c.updateWard);
r.post('/beds/rooms', manage, c.createRoom);

r.get('/beds/tariffs', read, c.listTariffs);
r.post('/beds/tariffs', manage, c.createTariff);

r.get('/beds', read, c.listBeds);
r.post('/beds/beds', manage, c.createBed);
r.patch('/beds/beds/:id', manage, c.updateBed);
r.get('/beds/:id', read, c.getBed);
r.patch('/beds/:id/status', statusUpdate, c.updateBedStatus);

export const bedsRoutes = r.router;

