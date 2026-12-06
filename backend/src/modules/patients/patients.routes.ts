import multer from 'multer';
import { env } from '../../config/env.ts';
import { createRouter } from '../../common/router.ts';
import { patientsController as c } from './patients.controller.ts';

const r = createRouter();
const read = { permission: 'patients.read' } as const;

// Documents are held in memory only long enough to check their type and store them.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: env.UPLOAD_MAX_MB * 1024 * 1024, files: 1 } });

r.get('/patients', read, c.search);
r.post('/patients', { permission: 'patients.create' }, c.register);
// Before /patients/:id, so "duplicates" is not read as an id.
r.get('/patients/duplicates', { permission: 'patients.merge' }, c.duplicates);
r.post('/patients/merge', { permission: 'patients.merge' }, c.merge);
r.put('/patients/:id/photo', { permission: 'patients.update' }, upload.single('file'), c.uploadPhoto);
r.get('/patients/:id/photo', read, c.openPhoto);
r.get('/patients/:id', read, c.get);
r.patch('/patients/:id', { permission: 'patients.update' }, c.update);
r.put('/patients/:id/medical-history', { permission: 'patients.history.update' }, c.updateMedicalHistory);
r.get('/patients/:id/timeline', read, c.timeline);

r.get('/patients/:id/vitals', read, c.listVitals);
r.post('/patients/:id/vitals', { permission: 'patients.vitals.record' }, c.recordVitals);
r.post('/patients/:id/vitals/:vitalsId/entered-in-error', { permission: 'patients.vitals.record' }, c.markVitalsEnteredInError);

r.get('/patients/:id/documents', read, c.listDocuments);
r.post('/patients/:id/documents', { permission: 'patients.documents.upload' }, upload.single('file'), c.uploadDocument);
r.get('/patients/:id/documents/:documentId/file', read, c.openDocument);
r.delete('/patients/:id/documents/:documentId', { permission: 'patients.documents.delete' }, c.removeDocument);
r.get('/patients/:id/consents', read, c.listConsents);
r.post('/patients/:id/consents', { permission: 'patients.consents.record' }, c.recordConsent);
r.post('/patients/:id/consents/:consentId/withdraw', { permission: 'patients.consents.record' }, c.withdrawConsent);
r.get('/patients/:id/consents/:consentId/signature', read, c.openConsentSignature);

export const patientsRoutes = r.router;
