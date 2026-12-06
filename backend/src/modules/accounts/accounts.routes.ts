import { createRouter } from '../../common/router.ts';
import { accountsController as c } from './accounts.controller.ts';

const r = createRouter();
const read = { permission: 'accounts.read' } as const;
const manage = { permission: 'accounts.vouchers.manage' } as const;

r.get('/accounts/chart', read, c.chart);
r.post('/accounts/groups', manage, c.createGroup);
r.post('/accounts/ledgers', manage, c.createLedger);
r.patch('/accounts/ledgers/:id', manage, c.updateLedger);
r.get('/accounts/ledgers/:id/statement', read, c.ledgerStatement);

r.get('/accounts/vouchers', read, c.listVouchers);
r.post('/accounts/vouchers', manage, c.createVoucher);
r.get('/accounts/vouchers/:id', read, c.getVoucher);
r.post('/accounts/vouchers/:id/reverse', manage, c.reverseVoucher);

r.get('/accounts/day-end', read, c.dayEndPreview);
r.post('/accounts/day-end', { permission: 'accounts.post' }, c.postDayEnd);

r.get('/accounts/trial-balance', read, c.trialBalance);
r.get('/accounts/day-book', read, c.dayBook);
r.get('/accounts/tally-export', read, c.tallyExport);

export const accountsRoutes = r.router;
