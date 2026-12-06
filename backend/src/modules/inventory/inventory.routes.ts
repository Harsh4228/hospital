import { createRouter } from '../../common/router.ts';
import { inventoryController as c } from './inventory.controller.ts';
import { purchaseOrdersController as p } from './purchase-orders.controller.ts';

const r = createRouter();
const read = { permission: 'inventory.read' } as const;

r.get('/inventory/items', read, c.listItems);
r.post('/inventory/items', { permission: 'inventory.items.manage' }, c.createItem);
r.get('/inventory/items/:id', read, c.getItem);
r.patch('/inventory/items/:id', { permission: 'inventory.items.manage' }, c.updateItem);
r.post('/inventory/items/:id/adjustments', { permission: 'inventory.stock.adjust' }, c.adjustStock);
r.post('/inventory/items/:id/write-off-expired', { permission: 'inventory.stock.adjust' }, c.writeOffExpired);
// Soft delete: the remaining stock is written off and the history kept.
r.post('/inventory/items/:id/remove', { permission: 'inventory.items.manage' }, c.removeItem);

r.get('/inventory/overview', read, c.getOverview);
r.get('/inventory/batches', read, c.listBatches);

r.get('/inventory/locations', read, c.listLocations);
r.post('/inventory/locations', { permission: 'inventory.items.manage' }, c.createLocation);
r.patch('/inventory/locations/:id', { permission: 'inventory.items.manage' }, c.updateLocation);

r.get('/inventory/suppliers', read, c.listSuppliers);
r.post('/inventory/suppliers', { permission: 'inventory.suppliers.manage' }, c.createSupplier);
r.patch('/inventory/suppliers/:id', { permission: 'inventory.suppliers.manage' }, c.updateSupplier);

r.get('/inventory/purchases', read, c.listPurchases);
r.post('/inventory/purchases', { permission: 'inventory.purchases.create' }, c.createPurchase);
r.get('/inventory/purchases/:id', read, c.getPurchase);

r.get('/inventory/indents', read, c.listIndents);
r.post('/inventory/indents', { permission: 'inventory.indents.create' }, c.createIndent);
r.get('/inventory/indents/:id', read, c.getIndent);
r.post('/inventory/indents/:id/issue', { permission: 'inventory.indents.issue' }, c.issueIndent);
// The requester may cancel their own; the store may cancel any (the service checks which).
r.post('/inventory/indents/:id/cancel', { permission: 'inventory.indents.create' }, c.cancelIndent);

// Purchase orders: drafted and submitted by the store, approved by someone else.
const po = { permission: 'inventory.po.manage' } as const;
r.get('/inventory/purchase-orders', read, p.listOrders);
r.post('/inventory/purchase-orders', po, p.createOrder);
r.get('/inventory/purchase-orders/:id', read, p.getOrder);
r.patch('/inventory/purchase-orders/:id', po, p.updateOrder);
r.post('/inventory/purchase-orders/:id/submit', po, p.submitOrder);
r.post('/inventory/purchase-orders/:id/cancel', po, p.cancelOrder);
r.post('/inventory/purchase-orders/:id/approve', { permission: 'inventory.po.approve' }, p.approveOrder);
r.post('/inventory/purchase-orders/:id/reject', { permission: 'inventory.po.approve' }, p.rejectOrder);

r.get('/inventory/vendor-returns', read, p.listReturns);
r.post('/inventory/vendor-returns', { permission: 'inventory.returns.manage' }, p.createReturn);
r.get('/inventory/vendor-returns/:id', read, p.getReturn);

export const inventoryRoutes = r.router;
