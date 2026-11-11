import { createRouter } from '../../common/router.ts';
import { billingController as c } from './billing.controller.ts';

const r = createRouter();
const read = { permission: 'billing.read' } as const;
const makeBills = { permission: 'billing.bills.create' } as const;

r.get('/billing/bills', read, c.listBills);
r.post('/billing/bills', makeBills, c.createBill);
r.get('/billing/bills/:id', read, c.getBill);
r.patch('/billing/bills/:id', makeBills, c.updateBill);
// A discount also needs billing.discount.approve (checked by the service).
r.post('/billing/bills/:id/finalise', makeBills, c.finaliseBill);
// A final bill also needs billing.bills.cancel (checked by the service).
r.post('/billing/bills/:id/cancel', makeBills, c.cancelBill);

r.get('/billing/payments', read, c.listPayments);
r.get('/billing/payments/:id', read, c.getPayment);
// Refunds also need billing.refunds.create (checked by the service).
r.post('/billing/payments', { anyPermission: ['billing.payments.record', 'billing.refunds.create'] }, c.createPayment);

r.get('/billing/patients/:patientId/account', read, c.patientAccount);
r.get('/billing/patients/:patientId/services', read, c.patientServices);
r.get('/billing/collections', read, c.collections);

export const billingRoutes = r.router;
