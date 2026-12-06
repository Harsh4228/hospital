import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import { idParams } from './inventory.schemas.ts';
import {
  cancelPurchaseOrderBody,
  createPurchaseOrderBody,
  createVendorReturnBody,
  listPurchaseOrdersQuery,
  listVendorReturnsQuery,
  rejectPurchaseOrderBody,
  updatePurchaseOrderBody,
  versionBody,
} from './purchase-orders.schemas.ts';
import { purchaseOrdersService as s } from './purchase-orders.service.ts';

export const purchaseOrdersController = {
  listOrders: validate({ query: listPurchaseOrdersQuery }, async (req, res) => {
    res.json(await s.listOrders(authed(req.ctx), req.valid.query));
  }),

  getOrder: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await s.getOrder(authed(req.ctx), req.valid.params.id) });
  }),

  createOrder: validate({ body: createPurchaseOrderBody }, async (req, res) => {
    res.status(201).json({ data: await s.createOrder(authed(req.ctx), req.valid.body) });
  }),

  updateOrder: validate({ params: idParams, body: updatePurchaseOrderBody }, async (req, res) => {
    res.json({ data: await s.updateOrder(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  submitOrder: validate({ params: idParams, body: versionBody }, async (req, res) => {
    res.json({ data: await s.submitOrder(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  approveOrder: validate({ params: idParams, body: versionBody }, async (req, res) => {
    res.json({ data: await s.decideOrder(authed(req.ctx), req.valid.params.id, { version: req.valid.body.version, approve: true }) });
  }),

  rejectOrder: validate({ params: idParams, body: rejectPurchaseOrderBody }, async (req, res) => {
    res.json({ data: await s.decideOrder(authed(req.ctx), req.valid.params.id, { ...req.valid.body, approve: false }) });
  }),

  cancelOrder: validate({ params: idParams, body: cancelPurchaseOrderBody }, async (req, res) => {
    res.json({ data: await s.cancelOrder(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listReturns: validate({ query: listVendorReturnsQuery }, async (req, res) => {
    res.json(await s.listReturns(authed(req.ctx), req.valid.query));
  }),

  getReturn: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await s.getReturn(authed(req.ctx), req.valid.params.id) });
  }),

  createReturn: validate({ body: createVendorReturnBody }, async (req, res) => {
    res.status(201).json({ data: await s.createReturn(authed(req.ctx), req.valid.body) });
  }),
};
