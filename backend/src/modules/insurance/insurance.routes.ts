import multer from 'multer';
import { env } from '../../config/env.ts';
import { createRouter } from '../../common/router.ts';
import { insuranceController as c } from './insurance.controller.ts';

const r = createRouter();
const read = { permission: 'insurance.read' } as const;
const manage = { permission: 'insurance.manage' } as const;
const masters = { permission: 'insurance.masters.manage' } as const;

// Documents are held in memory only long enough to check their type and store them.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: env.UPLOAD_MAX_MB * 1024 * 1024, files: 1 } });

r.get('/insurance/payers', read, c.listPayers);
r.post('/insurance/payers', masters, c.createPayer);
r.patch('/insurance/payers/:id', masters, c.updatePayer);

r.get('/insurance/policies', read, c.listPolicies);
r.post('/insurance/policies', manage, c.createPolicy);
r.patch('/insurance/policies/:id', manage, c.updatePolicy);

r.get('/insurance/preauths', read, c.listPreauths);
r.post('/insurance/preauths', manage, c.createPreauth);
r.get('/insurance/preauths/:id', read, c.getPreauth);
r.post('/insurance/preauths/:id/status', manage, c.transitionPreauth);
r.post('/insurance/preauths/:id/enhancements', manage, c.requestEnhancement);
r.post('/insurance/preauths/:id/enhancements/:enhancementId/decision', manage, c.decideEnhancement);
r.post('/insurance/preauths/:id/documents', manage, upload.single('file'), c.uploadPreauthDocument);

r.get('/insurance/claims', read, c.listClaims);
r.post('/insurance/claims', manage, c.createClaim);
r.get('/insurance/claims/:id', read, c.getClaim);
r.post('/insurance/claims/:id/status', manage, c.transitionClaim);
r.post('/insurance/claims/:id/settlement', manage, c.settleClaim);
r.post('/insurance/claims/:id/documents', manage, upload.single('file'), c.uploadClaimDocument);

r.get('/insurance/documents/:id/file', read, c.openDocument);

export const insuranceRoutes = r.router;
