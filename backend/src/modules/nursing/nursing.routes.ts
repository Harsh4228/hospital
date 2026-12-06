import { createRouter } from '../../common/router.ts';
import { nursingController as c } from './nursing.controller.ts';

// Nurse tasks (GET /nursing/tasks) belong to the emergency module and stay there.
const r = createRouter();
const read = { permission: 'nursing.read' } as const;
const handover = { permission: 'nursing.handover.manage' } as const;
const io = { permission: 'nursing.io.chart' } as const;

r.get('/nursing/handovers/ward', read, c.wardHandovers);
r.get('/nursing/handovers/receivers', handover, c.receivers);
r.get('/nursing/handovers/mine', handover, c.pendingForMe);
r.get('/nursing/handovers/:id', read, c.getHandover);
r.patch('/nursing/handovers/:id', handover, c.updateHandover);
r.post('/nursing/handovers/:id/acknowledge', handover, c.acknowledge);
r.get('/nursing/admissions/:admissionId/handovers', read, c.listHandovers);
r.post('/nursing/admissions/:admissionId/handovers', handover, c.createHandover);

r.get('/nursing/admissions/:admissionId/intake-output', read, c.ioChart);
r.post('/nursing/admissions/:admissionId/intake-output', io, c.addIoEntry);
r.post('/nursing/admissions/:admissionId/intake-output/:entryId/entered-in-error', io, c.markIoError);

export const nursingRoutes = r.router;
