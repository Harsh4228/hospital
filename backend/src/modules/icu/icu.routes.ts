import { createRouter } from '../../common/router.ts';
import { icuController as c } from './icu.controller.ts';

const r = createRouter();
const read = { permission: 'icu.read' } as const;
const chart = { permission: 'icu.chart' } as const;

r.get('/icu/patients', read, c.patients);
r.get('/icu/admissions/:admissionId/flowsheet', read, c.flowsheet);
r.post('/icu/admissions/:admissionId/flowsheet', chart, c.addEntry);
r.post('/icu/admissions/:admissionId/flowsheet/:entryId/entered-in-error', chart, c.markError);

export const icuRoutes = r.router;
