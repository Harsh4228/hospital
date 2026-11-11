import { createRouter } from '../../common/router.ts';
import { pharmacyController as c } from './pharmacy.controller.ts';

const r = createRouter();
const read = { permission: 'pharmacy.read' } as const;

r.get('/pharmacy/overview', read, c.getOverview);

r.get('/pharmacy/medicines', read, c.listMedicines);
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

export const pharmacyRoutes = r.router;

