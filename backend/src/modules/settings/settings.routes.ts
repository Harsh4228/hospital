import { createRouter } from '../../common/router.ts';
import { settingsController as c } from './settings.controller.ts';

const r = createRouter();
const read = { permission: 'settings.read' } as const;
const manage = { permission: 'settings.masters.manage' } as const;

// The public website's front page: name, contact details, active departments. No login.
r.get('/public/hospital', 'public', c.getPublicHospital);

// Every logged-in user can read the hospital profile: it heads every print.
r.get('/settings/hospital', 'authenticated', c.getHospital);
r.put('/settings/hospital', { permission: 'settings.hospital.update' }, c.updateHospital);

r.get('/settings/departments', read, c.listDepartments);
r.post('/settings/departments', manage, c.createDepartment);
r.patch('/settings/departments/:id', manage, c.updateDepartment);

r.get('/settings/taxes', read, c.listTaxes);
r.post('/settings/taxes', manage, c.createTax);
r.patch('/settings/taxes/:id', manage, c.updateTax);

r.get('/settings/services', read, c.listServices);
r.get('/settings/services/:id', read, c.getService);
r.post('/settings/services', manage, c.createService);
r.patch('/settings/services/:id', manage, c.updateService);

r.get('/settings/id-formats', read, c.listIdFormats);
r.patch('/settings/id-formats/:key', manage, c.updateIdFormat);

export const settingsRoutes = r.router;
