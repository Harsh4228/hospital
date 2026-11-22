import { createRouter } from '../../common/router.ts';
import { pharmacyController as c } from './pharmacy.controller.ts';

const r = createRouter();
const read = { permission: 'pharmacy.read' } as const;

r.get('/pharmacy/overview', read, c.getOverview);

// Doctors search the list when they prescribe (OPD and the inpatient medication chart).
r.get('/pharmacy/medicines', { anyPermission: ['pharmacy.read', 'opd.consult', 'ipd.medications.order'] }, c.listMedicines);
r.post('/pharmacy/medicines', { permission: 'pharmacy.medicines.manage' }, c.createMedicine);
r.get('/pharmacy/medicines/:id', read, c.getMedicine);
r.patch('/pharmacy/medicines/:id', { permission: 'pharmacy.medicines.manage' }, c.updateMedicine);

r.get('/pharmacy/batches', read, c.listBatches);

r.get('/pharmacy/purchases', read, c.listPurchases);
r.post('/pharmacy/purchases', { permission: 'pharmacy.purchases.create' }, c.createPurchase);
r.get('/pharmacy/purchases/:id', read, c.getPurchase);

r.post('/pharmacy/adjustments', { permission: 'pharmacy.stock.adjust' }, c.createAdjustment);

r.get('/pharmacy/prescriptions', { permission: 'pharmacy.dispense' }, c.listPrescriptions);
r.get('/pharmacy/prescriptions/:visitId', { permission: 'pharmacy.dispense' }, c.getPrescription);
r.post('/pharmacy/dispense', { permission: 'pharmacy.dispense' }, c.dispense);

r.get('/pharmacy/sales', read, c.listSales);
r.post('/pharmacy/sales', { permission: 'pharmacy.dispense' }, c.createSale);
r.get('/pharmacy/sales/:id', read, c.getSale);

r.post('/pharmacy/returns', { permission: 'pharmacy.returns.create' }, c.createReturn);

// Ward indents: the ward asks, the pharmacist dispenses onto the running bill.
r.get('/pharmacy/indent-medicines', { permission: 'pharmacy.indents.create' }, c.listIndentMedicines);
r.get('/pharmacy/indent-admissions/:admissionId', { permission: 'pharmacy.indents.create' }, c.getIndentAdmission);
r.get('/pharmacy/indents', { permission: 'pharmacy.indents.read' }, c.listIndents);
r.post('/pharmacy/indents', { permission: 'pharmacy.indents.create' }, c.createIndent);
r.get('/pharmacy/indents/:id', { permission: 'pharmacy.indents.read' }, c.getIndent);
r.post('/pharmacy/indents/:id/dispense', { permission: 'pharmacy.dispense' }, c.dispenseIndent);
r.post('/pharmacy/indents/:id/cancel', { permission: 'pharmacy.indents.create' }, c.cancelIndent);

export const pharmacyRoutes = r.router;

