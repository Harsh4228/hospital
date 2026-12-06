import { createRouter } from '../../common/router.ts';
import { misController as c } from './mis.controller.ts';

const r = createRouter();
const read = { permission: 'mis.read' } as const;

r.get('/mis/dashboard', read, c.dashboard);
r.get('/mis/doctors', read, c.doctors);
r.get('/mis/diseases', read, c.diseases);

export const misRoutes = r.router;
