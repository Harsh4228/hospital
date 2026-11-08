import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import { idParams, listVisitsQuery, startVisitBody, updateVisitBody, versionBody } from './opd.schemas.ts';
import { opdService } from './opd.service.ts';

export const opdController = {
  list: validate({ query: listVisitsQuery }, async (req, res) => {
    res.json(await opdService.list(authed(req.ctx), req.valid.query));
  }),

  start: validate({ body: startVisitBody }, async (req, res) => {
    res.status(201).json({ data: await opdService.start(authed(req.ctx), req.valid.body.appointmentId) });
  }),

  get: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await opdService.get(authed(req.ctx), req.valid.params.id) });
  }),

  save: validate({ params: idParams, body: updateVisitBody }, async (req, res) => {
    res.json({ data: await opdService.save(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  complete: validate({ params: idParams, body: versionBody }, async (req, res) => {
    res.json({ data: await opdService.complete(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  makeBill: validate({ params: idParams, body: versionBody }, async (req, res) => {
    res.status(201).json({ data: await opdService.makeBill(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
};
