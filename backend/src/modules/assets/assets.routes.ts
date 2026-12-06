import multer from 'multer';
import { env } from '../../config/env.ts';
import { createRouter } from '../../common/router.ts';
import { assetsController as c } from './assets.controller.ts';

const r = createRouter();
const read = { permission: 'assets.read' } as const;
const manage = { permission: 'assets.manage' } as const;

// Certificates are held in memory only long enough to check their type and store them.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: env.UPLOAD_MAX_MB * 1024 * 1024, files: 1 } });

// Staff reporting a fault find the asset in the same list.
r.get('/assets', { anyPermission: ['assets.read', 'assets.report'] }, c.listAssets);
r.post('/assets', manage, c.createAsset);
// Before /assets/:id, so these are not read as ids.
r.get('/assets/maintenance-due', read, c.listDue);
r.get('/assets/breakdowns', { anyPermission: ['assets.read', 'assets.report'] }, c.listBreakdowns);
r.post('/assets/breakdowns', { permission: 'assets.report' }, c.reportBreakdown);
r.post('/assets/breakdowns/:id/assign', manage, c.assignBreakdown);
r.post('/assets/breakdowns/:id/resolve', manage, c.resolveBreakdown);
r.patch('/assets/pm-schedules/:id', manage, c.updateSchedule);
r.post('/assets/pm-schedules/:id/visits', manage, c.recordVisit);

r.get('/assets/:id', read, c.getAsset);
r.patch('/assets/:id', manage, c.updateAsset);
r.post('/assets/:id/condemn', manage, c.condemnAsset);
r.post('/assets/:id/pm-schedules', manage, c.createSchedule);
r.post('/assets/:id/calibrations', manage, upload.single('file'), c.recordCalibration);
r.get('/assets/:id/calibrations/:calibrationId/certificate', read, c.openCertificate);

export const assetsRoutes = r.router;
