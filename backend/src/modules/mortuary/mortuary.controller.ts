import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import { admitBody, certificateBody, createChamberBody, idParams, listCasesQuery, moveChamberBody, releaseBody, updateCaseBody, updateChamberBody } from './mortuary.schemas.ts';
import { mortuaryService as s } from './mortuary.service.ts';

export const mortuaryController = {
  board: validate({}, async (req, res) => {
    res.json({ data: await s.board(authed(req.ctx)) });
  }),

  createChamber: validate({ body: createChamberBody }, async (req, res) => {
    res.status(201).json({ data: await s.createChamber(authed(req.ctx), req.valid.body) });
  }),

  updateChamber: validate({ params: idParams, body: updateChamberBody }, async (req, res) => {
    res.json({ data: await s.updateChamber(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listCases: validate({ query: listCasesQuery }, async (req, res) => {
    res.json(await s.listCases(authed(req.ctx), req.valid.query));
  }),

  admit: validate({ body: admitBody }, async (req, res) => {
    res.status(201).json({ data: await s.admit(authed(req.ctx), req.valid.body) });
  }),

  getCase: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await s.getCase(authed(req.ctx), req.valid.params.id) });
  }),

  updateCase: validate({ params: idParams, body: updateCaseBody }, async (req, res) => {
    res.json({ data: await s.updateCase(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  moveChamber: validate({ params: idParams, body: moveChamberBody }, async (req, res) => {
    res.json({ data: await s.moveChamber(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  saveCertificate: validate({ params: idParams, body: certificateBody }, async (req, res) => {
    res.json({ data: await s.saveCertificate(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  release: validate({ params: idParams, body: releaseBody }, async (req, res) => {
    res.json({ data: await s.release(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
};
