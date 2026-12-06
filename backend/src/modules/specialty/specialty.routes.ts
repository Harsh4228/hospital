import { createRouter } from '../../common/router.ts';
import { specialtyController as c } from './specialty.controller.ts';

const r = createRouter();
const read = { permission: 'specialty.read' } as const;
const manage = { permission: 'specialty.manage' } as const;

r.get('/specialty/anc/pregnancies', read, c.listPregnancies);
r.post('/specialty/anc/pregnancies', manage, c.createPregnancy);
r.get('/specialty/anc/pregnancies/:id', read, c.getPregnancy);
r.patch('/specialty/anc/pregnancies/:id', manage, c.updatePregnancy);
r.post('/specialty/anc/pregnancies/:id/error', manage, c.markPregnancyError);
r.post('/specialty/anc/pregnancies/:id/visits', manage, c.addVisit);
r.post('/specialty/anc/pregnancies/:id/visits/:childId/error', manage, c.markVisitError);

r.get('/specialty/dialysis/sessions', read, c.listDialysis);
r.post('/specialty/dialysis/sessions', manage, c.createDialysis);
r.get('/specialty/dialysis/sessions/:id', read, c.getDialysis);
r.post('/specialty/dialysis/sessions/:id/error', manage, c.markDialysisError);

r.get('/specialty/physio/plans', read, c.listPlans);
r.post('/specialty/physio/plans', manage, c.createPlan);
r.get('/specialty/physio/plans/:id', read, c.getPlan);
r.patch('/specialty/physio/plans/:id', manage, c.updatePlan);
r.post('/specialty/physio/plans/:id/error', manage, c.markPlanError);
r.post('/specialty/physio/plans/:id/sessions', manage, c.addSession);
r.post('/specialty/physio/plans/:id/sessions/:childId/error', manage, c.markSessionError);

export const specialtyRoutes = r.router;
