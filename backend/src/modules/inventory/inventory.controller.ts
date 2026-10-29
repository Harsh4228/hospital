import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import {
  cancelIndentBody,
  createIndentBody,
  createItemBody,
  createPurchaseBody,
  createSupplierBody,
  idParams,
  issueIndentBody,
  listIndentsQuery,
  listItemsQuery,
  listPurchasesQuery,
  listSuppliersQuery,
  updateItemBody,
  updateSupplierBody,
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
