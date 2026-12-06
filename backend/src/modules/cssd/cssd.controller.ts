import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import { createCycleBody, idParams, issueBody, listCyclesQuery, listSetsQuery, resultsBody, returnBody, setBody, updateSetBody } from './cssd.schemas.ts';
import { cssdService } from './cssd.service.ts';

export const cssdController = {
  listSets: validate({ query: listSetsQuery }, async (req, res) => {
    res.json(await cssdService.listSets(authed(req.ctx), req.valid.query));
  }),
  getSet: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await cssdService.getSet(authed(req.ctx), req.valid.params.id) });
  }),
  createSet: validate({ body: setBody }, async (req, res) => {
    res.status(201).json({ data: await cssdService.createSet(authed(req.ctx), req.valid.body) });
  }),
  updateSet: validate({ params: idParams, body: updateSetBody }, async (req, res) => {
    res.json({ data: await cssdService.updateSet(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  issueSet: validate({ params: idParams, body: issueBody }, async (req, res) => {
    res.json({ data: await cssdService.issueSet(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  returnSet: validate({ params: idParams, body: returnBody }, async (req, res) => {
    res.json({ data: await cssdService.returnSet(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listCycles: validate({ query: listCyclesQuery }, async (req, res) => {
    res.json(await cssdService.listCycles(authed(req.ctx), req.valid.query));
  }),
  getCycle: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await cssdService.getCycle(authed(req.ctx), req.valid.params.id) });
  }),
  createCycle: validate({ body: createCycleBody }, async (req, res) => {
    res.status(201).json({ data: await cssdService.createCycle(authed(req.ctx), req.valid.body) });
  }),
  recordResults: validate({ params: idParams, body: resultsBody }, async (req, res) => {
    res.json({ data: await cssdService.recordResults(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
};
