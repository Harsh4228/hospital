import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import {
  acknowledgeBody,
  admissionParams,
  createHandoverBody,
  createIoEntryBody,
  entryParams,
  idParams,
  ioChartQuery,
  listHandoversQuery,
  markIoErrorBody,
  updateHandoverBody,
  wardHandoverQuery,
} from './nursing.schemas.ts';
import { nursingService } from './nursing.service.ts';

export const nursingController = {
  receivers: validate({}, async (req, res) => {
    res.json({ data: await nursingService.receivers(authed(req.ctx)) });
  }),

  wardHandovers: validate({ query: wardHandoverQuery }, async (req, res) => {
    res.json({ data: await nursingService.wardHandovers(authed(req.ctx), req.valid.query.wardId) });
  }),

  pendingForMe: validate({}, async (req, res) => {
    res.json({ data: await nursingService.pendingForMe(authed(req.ctx)) });
  }),

  listHandovers: validate({ params: admissionParams, query: listHandoversQuery }, async (req, res) => {
    res.json(await nursingService.listHandovers(authed(req.ctx), req.valid.params.admissionId, req.valid.query));
  }),

  createHandover: validate({ params: admissionParams, body: createHandoverBody }, async (req, res) => {
    res.status(201).json({ data: await nursingService.createHandover(authed(req.ctx), req.valid.params.admissionId, req.valid.body) });
  }),

  getHandover: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await nursingService.getHandover(authed(req.ctx), req.valid.params.id) });
  }),

  updateHandover: validate({ params: idParams, body: updateHandoverBody }, async (req, res) => {
    res.json({ data: await nursingService.updateHandover(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  acknowledge: validate({ params: idParams, body: acknowledgeBody }, async (req, res) => {
    res.json({ data: await nursingService.acknowledge(authed(req.ctx), req.valid.params.id, req.valid.body.version) });
  }),

  ioChart: validate({ params: admissionParams, query: ioChartQuery }, async (req, res) => {
    res.json({ data: await nursingService.ioChart(authed(req.ctx), req.valid.params.admissionId, req.valid.query.date) });
  }),

  addIoEntry: validate({ params: admissionParams, body: createIoEntryBody }, async (req, res) => {
    res.status(201).json({ data: await nursingService.addIoEntry(authed(req.ctx), req.valid.params.admissionId, req.valid.body) });
  }),

  markIoError: validate({ params: entryParams, body: markIoErrorBody }, async (req, res) => {
    res.json({ data: await nursingService.markIoError(authed(req.ctx), req.valid.params.admissionId, req.valid.params.entryId, req.valid.body) });
  }),
};
