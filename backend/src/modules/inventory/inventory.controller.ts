import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import {
  adjustStockBody,
  cancelIndentBody,
  createIndentBody,
  createItemBody,
  createLocationBody,
  createPurchaseBody,
  createSupplierBody,
  idParams,
  issueIndentBody,
  listBatchesQuery,
  listIndentsQuery,
  listItemsQuery,
  listLocationsQuery,
  listPurchasesQuery,
  listSuppliersQuery,
  removeItemBody,
  updateItemBody,
  updateLocationBody,
  updateSupplierBody,
  writeOffExpiredBody,
} from './inventory.schemas.ts';
import { inventoryService } from './inventory.service.ts';

export const inventoryController = {
  listItems: validate({ query: listItemsQuery }, async (req, res) => {
    res.json(await inventoryService.listItems(authed(req.ctx), req.valid.query));
  }),

  getItem: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await inventoryService.getItem(authed(req.ctx), req.valid.params.id) });
  }),

  createItem: validate({ body: createItemBody }, async (req, res) => {
    res.status(201).json({ data: await inventoryService.createItem(authed(req.ctx), req.valid.body) });
  }),

  updateItem: validate({ params: idParams, body: updateItemBody }, async (req, res) => {
    res.json({ data: await inventoryService.updateItem(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  adjustStock: validate({ params: idParams, body: adjustStockBody }, async (req, res) => {
    res.status(201).json({ data: await inventoryService.adjustStock(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  writeOffExpired: validate({ params: idParams, body: writeOffExpiredBody }, async (req, res) => {
    res.status(201).json({ data: await inventoryService.writeOffExpired(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  removeItem: validate({ params: idParams, body: removeItemBody }, async (req, res) => {
    await inventoryService.removeItem(authed(req.ctx), req.valid.params.id, req.valid.body);
    res.status(204).end();
  }),

  getOverview: validate({}, async (req, res) => {
    res.json({ data: await inventoryService.getOverview(authed(req.ctx)) });
  }),

  listBatches: validate({ query: listBatchesQuery }, async (req, res) => {
    res.json(await inventoryService.listBatches(authed(req.ctx), req.valid.query));
  }),

  listLocations: validate({ query: listLocationsQuery }, async (req, res) => {
    res.json(await inventoryService.listLocations(authed(req.ctx), req.valid.query));
  }),

  createLocation: validate({ body: createLocationBody }, async (req, res) => {
    res.status(201).json({ data: await inventoryService.createLocation(authed(req.ctx), req.valid.body) });
  }),

  updateLocation: validate({ params: idParams, body: updateLocationBody }, async (req, res) => {
    res.json({ data: await inventoryService.updateLocation(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listSuppliers: validate({ query: listSuppliersQuery }, async (req, res) => {
    res.json(await inventoryService.listSuppliers(authed(req.ctx), req.valid.query));
  }),

  createSupplier: validate({ body: createSupplierBody }, async (req, res) => {
    res.status(201).json({ data: await inventoryService.createSupplier(authed(req.ctx), req.valid.body) });
  }),

  updateSupplier: validate({ params: idParams, body: updateSupplierBody }, async (req, res) => {
    res.json({ data: await inventoryService.updateSupplier(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listPurchases: validate({ query: listPurchasesQuery }, async (req, res) => {
    res.json(await inventoryService.listPurchases(authed(req.ctx), req.valid.query));
  }),

  getPurchase: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await inventoryService.getPurchase(authed(req.ctx), req.valid.params.id) });
  }),

  createPurchase: validate({ body: createPurchaseBody }, async (req, res) => {
    res.status(201).json({ data: await inventoryService.createPurchase(authed(req.ctx), req.valid.body) });
  }),

  listIndents: validate({ query: listIndentsQuery }, async (req, res) => {
    res.json(await inventoryService.listIndents(authed(req.ctx), req.valid.query));
  }),

  getIndent: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await inventoryService.getIndent(authed(req.ctx), req.valid.params.id) });
  }),

  createIndent: validate({ body: createIndentBody }, async (req, res) => {
    res.status(201).json({ data: await inventoryService.createIndent(authed(req.ctx), req.valid.body) });
  }),

  issueIndent: validate({ params: idParams, body: issueIndentBody }, async (req, res) => {
    res.json({ data: await inventoryService.issueIndent(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  cancelIndent: validate({ params: idParams, body: cancelIndentBody }, async (req, res) => {
    res.json({ data: await inventoryService.cancelIndent(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
};
