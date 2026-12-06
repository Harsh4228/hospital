import { createRouter } from '../../common/router.ts';
import { otController as c } from './ot.controller.ts';

const r = createRouter();
const read = { permission: 'ot.read' } as const;
const schedule = { permission: 'ot.schedule' } as const;
const record = { permission: 'ot.record' } as const;
const theatres = { permission: 'ot.theatres.manage' } as const;

r.get('/ot/theatres', read, c.listTheatres);
r.post('/ot/theatres', theatres, c.createTheatre);
r.patch('/ot/theatres/:id', theatres, c.updateTheatre);

r.get('/ot/schedule', read, c.schedule);
r.get('/ot/surgeries', read, c.list);
r.post('/ot/surgeries', schedule, c.book);
r.get('/ot/surgeries/:id', read, c.get);
r.patch('/ot/surgeries/:id/schedule', schedule, c.reschedule);
r.post('/ot/surgeries/:id/checklist', record, c.checklist);
r.post('/ot/surgeries/:id/status', record, c.status);
r.put('/ot/surgeries/:id/notes', record, c.notes);
r.post('/ot/surgeries/:id/addenda', record, c.addendum);

export const otRoutes = r.router;
