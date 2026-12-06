import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import { assignBody, cancelBody, checklistBody, createRequestBody, doneBody, idParams, listRequestsQuery, typeParams, versionBody } from './housekeeping.schemas.ts';
import { housekeepingService as s } from './housekeeping.service.ts';

export const housekeepingController = {
  board: validate({}, async (req, res) => {
    res.json({ data: await s.board(authed(req.ctx)) });
  }),

  listRequests: validate({ query: listRequestsQuery }, async (req, res) => {
    res.json(await s.listRequests(authed(req.ctx), req.valid.query));
  }),

  getRequest: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await s.getRequest(authed(req.ctx), req.valid.params.id) });
  }),

  createRequest: validate({ body: createRequestBody }, async (req, res) => {
    res.status(201).json({ data: await s.createRequest(authed(req.ctx), req.valid.body) });
  }),

  assign: validate({ params: idParams, body: assignBody }, async (req, res) => {
    res.json({ data: await s.assign(authed(req.ctx), req.valid.params.id, req.valid.body.version, req.valid.body.staffId) });
  }),

  start: validate({ params: idParams, body: versionBody }, async (req, res) => {
    res.json({ data: await s.start(authed(req.ctx), req.valid.params.id, req.valid.body.version) });
  }),

  markDone: validate({ params: idParams, body: doneBody }, async (req, res) => {
    res.json({ data: await s.markDone(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  verify: validate({ params: idParams, body: versionBody }, async (req, res) => {
    res.json({ data: await s.verify(authed(req.ctx), req.valid.params.id, req.valid.body.version) });
  }),

  cancel: validate({ params: idParams, body: cancelBody }, async (req, res) => {
    res.json({ data: await s.cancel(authed(req.ctx), req.valid.params.id, req.valid.body.version, req.valid.body.reason) });
  }),

  listChecklists: validate({}, async (req, res) => {
    res.json({ data: await s.listChecklists(authed(req.ctx)) });
  }),

  setChecklist: validate({ params: typeParams, body: checklistBody }, async (req, res) => {
    res.json({ data: await s.setChecklist(authed(req.ctx), req.valid.params.type, req.valid.body) });
  }),
};
