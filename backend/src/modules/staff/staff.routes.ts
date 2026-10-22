import { createRouter } from '../../common/router.ts';
import { staffController as c } from './staff.controller.ts';

const r = createRouter();
const read = { permission: 'staff.read' } as const;
const manage = { permission: 'staff.manage' } as const;
const schedules = { permission: 'staff.schedules.manage' } as const;

r.get('/staff', read, c.list);
r.post('/staff', manage, c.create);
r.get('/staff/:id', read, c.get);
r.patch('/staff/:id', manage, c.update);
r.put('/staff/:id/fees', manage, c.setFees);
// Also needs users.create; the service checks it.
r.post('/staff/:id/account', manage, c.createAccount);
r.put('/staff/:id/schedule', schedules, c.setSchedule);
r.post('/staff/:id/leaves', schedules, c.addLeave);
r.delete('/staff/:id/leaves/:leaveId', schedules, c.cancelLeave);

export const staffRoutes = r.router;
