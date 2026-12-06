import { createRouter } from '../../common/router.ts';
import { emergencyController as c } from './emergency.controller.ts';
import { mlcController as mlc } from './mlc.controller.ts';

const r = createRouter();

r.get('/emergency/cases', { permission: 'emergency.read' }, c.listCases);
r.post('/emergency/cases', { permission: 'emergency.register' }, c.createCase);
r.get('/emergency/cases/:id', { permission: 'emergency.read' }, c.getCase);
r.post('/emergency/cases/:id/complete-details', { permission: 'emergency.register' }, c.completeDetails);
r.patch('/emergency/cases/:id/triage', { permission: 'emergency.triage' }, c.updateTriage);
r.post('/emergency/cases/:id/notes', { permission: 'emergency.notes.write' }, c.addNote);
r.post('/emergency/cases/:id/notes/:noteId/entered-in-error', { permission: 'emergency.notes.write' }, c.markNoteError);
r.patch('/emergency/cases/:id/status', { permission: 'emergency.disposition' }, c.updateStatus);
r.post('/emergency/cases/:id/admit', { permission: 'emergency.disposition' }, c.admit);
r.get('/nursing/tasks', { permission: 'nursing.tasks.read' }, c.nurseTasks);

// Medico-legal cases.
const mlcRead = { permission: 'emergency.mlc.read' } as const;
const mlcManage = { permission: 'emergency.mlc.manage' } as const;
r.get('/emergency/mlc', mlcRead, mlc.register);
r.get('/emergency/cases/:id/mlc', mlcRead, mlc.get);
r.post('/emergency/cases/:id/mlc', mlcManage, mlc.mark);
r.patch('/emergency/cases/:id/mlc', mlcManage, mlc.update);
r.post('/emergency/cases/:id/mlc/entered-in-error', mlcManage, mlc.markError);
r.post('/emergency/cases/:id/mlc/intimations', mlcManage, mlc.addIntimation);
r.patch('/emergency/cases/:id/mlc/intimations/:intimationId', mlcManage, mlc.setReference);

export const emergencyRoutes = r.router;
