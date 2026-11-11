import { createRouter } from '../../common/router.ts';
import { reportsController as c } from './reports.controller.ts';

const r = createRouter();

const read = { permission: 'reports.read' } as const;
const revenue = { permission: 'reports.revenue' } as const;
const dues = { permission: 'reports.dues' } as const;

r.get('/reports/daily-summary', read, c.dailySummary);
r.get('/reports/daily-summary/export', read, c.exportDailySummary);
r.get('/reports/bed-occupancy', read, c.bedOccupancy);
r.get('/reports/bed-occupancy/export', read, c.exportBedOccupancy);
r.get('/reports/revenue', revenue, c.revenue);
r.get('/reports/revenue/export', revenue, c.exportRevenue);
r.get('/reports/pharmacy', revenue, c.pharmacy);
r.get('/reports/pharmacy/export', revenue, c.exportPharmacy);
r.get('/reports/pending-dues', dues, c.pendingDues);
r.get('/reports/pending-dues/export', dues, c.exportPendingDues);

export const reportsRoutes = r.router;
