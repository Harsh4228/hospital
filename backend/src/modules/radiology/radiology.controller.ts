import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import { addendumBody, cancelBody, createOrderBody, idParams, listOrdersQuery, performBody, reportBody, scheduleBody, versionBody } from './radiology.schemas.ts';
import { radiologyService } from './radiology.service.ts';

export const radiologyController = {
  listOrders: validate({ query: listOrdersQuery }, async (req, res) => {
    res.json(await radiologyService.listOrders(authed(req.ctx), req.valid.query));
  }),

  getOrder: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await radiologyService.getOrder(authed(req.ctx), req.valid.params.id) });
  }),

  createOrder: validate({ body: createOrderBody }, async (req, res) => {
    res.status(201).json({ data: await radiologyService.createOrder(authed(req.ctx), req.valid.body) });
  }),

  schedule: validate({ params: idParams, body: scheduleBody }, async (req, res) => {
    res.json({ data: await radiologyService.schedule(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  perform: validate({ params: idParams, body: performBody }, async (req, res) => {
    res.json({ data: await radiologyService.perform(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  cancel: validate({ params: idParams, body: cancelBody }, async (req, res) => {
    res.json({ data: await radiologyService.cancel(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  saveReport: validate({ params: idParams, body: reportBody }, async (req, res) => {
    res.json({ data: await radiologyService.saveReport(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  verify: validate({ params: idParams, body: versionBody }, async (req, res) => {
    res.json({ data: await radiologyService.verify(authed(req.ctx), req.valid.params.id, req.valid.body.version) });
  }),

  addAddendum: validate({ params: idParams, body: addendumBody }, async (req, res) => {
    res.status(201).json({ data: await radiologyService.addAddendum(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
};
