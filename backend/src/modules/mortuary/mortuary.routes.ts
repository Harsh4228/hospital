import { createRouter } from '../../common/router.ts';
import { mortuaryController as c } from './mortuary.controller.ts';

const r = createRouter();
const read = { permission: 'mortuary.read' } as const;
const manage = { permission: 'mortuary.manage' } as const;

r.get('/mortuary/chambers', read, c.board);
r.post('/mortuary/chambers', manage, c.createChamber);
r.patch('/mortuary/chambers/:id', manage, c.updateChamber);

r.get('/mortuary/cases', read, c.listCases);
r.post('/mortuary/cases', manage, c.admit);
r.get('/mortuary/cases/:id', read, c.getCase);
r.patch('/mortuary/cases/:id', manage, c.updateCase);
r.post('/mortuary/cases/:id/chamber', manage, c.moveChamber);
r.put('/mortuary/cases/:id/certificate', manage, c.saveCertificate);
r.post('/mortuary/cases/:id/release', { permission: 'mortuary.release' }, c.release);

export const mortuaryRoutes = r.router;
