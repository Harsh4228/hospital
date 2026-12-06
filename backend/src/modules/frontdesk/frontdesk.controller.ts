import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import { cancelPassBody, createPassBody, idParams, listPassesQuery, passActionBody, patientLocationQuery } from './frontdesk.schemas.ts';
import { frontdeskService } from './frontdesk.service.ts';

export const frontdeskController = {
  summary: validate({}, async (req, res) => {
    res.json({ data: await frontdeskService.summary(authed(req.ctx)) });
  }),

  beds: validate({}, async (req, res) => {
    res.json({ data: await frontdeskService.bedAvailability(authed(req.ctx)) });
  }),

  doctors: validate({}, async (req, res) => {
    res.json({ data: await frontdeskService.doctorsToday(authed(req.ctx)) });
  }),

  patientLocation: validate({ query: patientLocationQuery }, async (req, res) => {
    res.json({ data: await frontdeskService.patientLocation(authed(req.ctx), req.valid.query.patientId) });
  }),

  listPasses: validate({ query: listPassesQuery }, async (req, res) => {
    res.json(await frontdeskService.listPasses(authed(req.ctx), req.valid.query));
  }),

  getPass: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await frontdeskService.getPass(authed(req.ctx), req.valid.params.id) });
  }),

  issuePass: validate({ body: createPassBody }, async (req, res) => {
    res.status(201).json({ data: await frontdeskService.issuePass(authed(req.ctx), req.valid.body) });
  }),

  checkIn: validate({ params: idParams, body: passActionBody }, async (req, res) => {
    res.json({ data: await frontdeskService.checkIn(authed(req.ctx), req.valid.params.id, req.valid.body.version) });
  }),

  checkOut: validate({ params: idParams, body: passActionBody }, async (req, res) => {
    res.json({ data: await frontdeskService.checkOut(authed(req.ctx), req.valid.params.id, req.valid.body.version) });
  }),

  cancel: validate({ params: idParams, body: cancelPassBody }, async (req, res) => {
    res.json({ data: await frontdeskService.cancel(authed(req.ctx), req.valid.params.id, req.valid.body.version, req.valid.body.reason) });
  }),
};
