import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import { caseParams, intimationBody, intimationParams, intimationReferenceBody, markMlcBody, mlcErrorBody, mlcRegisterQuery, updateMlcBody } from './mlc.schemas.ts';
import { mlcService } from './mlc.service.ts';

export const mlcController = {
  register: validate({ query: mlcRegisterQuery }, async (req, res) => {
    res.json(await mlcService.register(authed(req.ctx), req.valid.query));
  }),

  get: validate({ params: caseParams }, async (req, res) => {
    res.json({ data: await mlcService.get(authed(req.ctx), req.valid.params.id) });
  }),

  mark: validate({ params: caseParams, body: markMlcBody }, async (req, res) => {
    res.status(201).json({ data: await mlcService.mark(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  update: validate({ params: caseParams, body: updateMlcBody }, async (req, res) => {
    res.json({ data: await mlcService.update(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  markError: validate({ params: caseParams, body: mlcErrorBody }, async (req, res) => {
    res.json({ data: await mlcService.markError(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  addIntimation: validate({ params: caseParams, body: intimationBody }, async (req, res) => {
    res.status(201).json({ data: await mlcService.addIntimation(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  setReference: validate({ params: intimationParams, body: intimationReferenceBody }, async (req, res) => {
    res.json({ data: await mlcService.setReference(authed(req.ctx), req.valid.params.id, req.valid.params.intimationId, req.valid.body) });
  }),
};
