import multer from 'multer';
import { createRouter } from '../../common/router.ts';
import { settingsController as c } from './settings.controller.ts';
import { LOGO_MAX_BYTES } from './settings.service.ts';

const r = createRouter();
const read = { permission: 'settings.read' } as const;
const manage = { permission: 'settings.masters.manage' } as const;
const updateHospital = { permission: 'settings.hospital.update' } as const;

// Held in memory only long enough to check its type and store it. The service checks the size
// too; multer stops a huge upload before it is read in full.
const logoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: LOGO_MAX_BYTES, files: 1 } });

// The public website's front page: name, contact details, active departments. No login.
r.get('/public/hospital', 'public', c.getPublicHospital);
// The logo heads prints and the public website, so it is public too.
r.get('/public/hospital/logo/:file', 'public', c.openLogo);

// Every logged-in user can read the hospital profile: it heads every print.
r.get('/settings/hospital', 'authenticated', c.getHospital);
r.put('/settings/hospital', updateHospital, c.updateHospital);
r.post('/settings/hospital/logo', updateHospital, logoUpload.single('file'), c.uploadLogo);
r.delete('/settings/hospital/logo', updateHospital, c.removeLogo);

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
