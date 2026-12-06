import { createRouter } from '../../common/router.ts';
import { qualityController as c } from './quality.controller.ts';

const r = createRouter();
const read = { permission: 'quality.read' } as const;
const manage = { permission: 'quality.manage' } as const;

r.get('/quality/dashboard', read, c.dashboard);

// Every staff role holds quality.incidents.report; reading incidents needs quality.read.
r.post('/quality/incidents', { permission: 'quality.incidents.report' }, c.reportIncident);
r.get('/quality/incidents', read, c.listIncidents);
r.get('/quality/incidents/:id', read, c.getIncident);
r.patch('/quality/incidents/:id', manage, c.updateIncident);
r.post('/quality/incidents/:id/capas', manage, c.addCapa);
r.patch('/quality/incidents/:id/capas/:capaId', manage, c.updateCapa);

r.get('/quality/indicators', read, c.listIndicators);
r.post('/quality/indicators', manage, c.createIndicator);
r.get('/quality/indicators/:id', read, c.getIndicator);
r.patch('/quality/indicators/:id', manage, c.updateIndicator);
r.get('/quality/indicators/:id/values', read, c.indicatorValues);
r.post('/quality/indicators/:id/values', manage, c.recordValue);

r.get('/quality/checklists', read, c.listChecklists);
r.post('/quality/checklists', manage, c.createChecklist);
r.get('/quality/checklists/:id', read, c.getChecklist);
r.patch('/quality/checklists/:id', manage, c.updateChecklist);

r.get('/quality/audits', read, c.listAudits);
r.post('/quality/audits', manage, c.conductAudit);
r.get('/quality/audits/:id', read, c.getAudit);

export const qualityRoutes = r.router;
