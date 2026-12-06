import { createRouter } from '../../common/router.ts';
import { sysadminController as c } from './sysadmin.controller.ts';

const r = createRouter();
const read = { permission: 'sysadmin.read' } as const;
const announcements = { permission: 'sysadmin.announcements.manage' } as const;
const backups = { permission: 'sysadmin.backups.manage' } as const;

r.get('/sysadmin/status', read, c.status);

// Every logged-in user's banner. Registered before /:id so "active" is not read as an id.
r.get('/sysadmin/announcements/active', 'authenticated', c.activeAnnouncements);
r.get('/sysadmin/announcements', announcements, c.listAnnouncements);
r.post('/sysadmin/announcements', announcements, c.createAnnouncement);
r.get('/sysadmin/announcements/:id', announcements, c.getAnnouncement);
r.patch('/sysadmin/announcements/:id', announcements, c.updateAnnouncement);
r.post('/sysadmin/announcements/:id/end', announcements, c.endAnnouncement);
r.delete('/sysadmin/announcements/:id', announcements, c.deleteAnnouncement);

r.get('/sysadmin/backups', read, c.listBackups);
r.post('/sysadmin/backups', backups, c.recordBackup);

export const sysadminRoutes = r.router;
