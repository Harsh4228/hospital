import { createRouter } from '../../common/router.ts';
import { cssdController as c } from './cssd.controller.ts';

const r = createRouter();
const read = { permission: 'cssd.read' } as const;
const manage = { permission: 'cssd.manage' } as const;

r.get('/cssd/sets', read, c.listSets);
r.post('/cssd/sets', manage, c.createSet);
r.get('/cssd/sets/:id', read, c.getSet);
r.patch('/cssd/sets/:id', manage, c.updateSet);
r.post('/cssd/sets/:id/issue', manage, c.issueSet);
r.post('/cssd/sets/:id/return', manage, c.returnSet);

r.get('/cssd/cycles', read, c.listCycles);
r.post('/cssd/cycles', manage, c.createCycle);
r.get('/cssd/cycles/:id', read, c.getCycle);
r.post('/cssd/cycles/:id/results', manage, c.recordResults);

export const cssdRoutes = r.router;
