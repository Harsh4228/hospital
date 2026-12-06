import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import {
  childParams,
  createDialysisBody,
  createPhysioPlanBody,
  createPhysioSessionBody,
  createPregnancyBody,
  createVisitBody,
  idParams,
  listDialysisQuery,
  listPhysioPlansQuery,
  listPregnanciesQuery,
  markErrorBody,
  updatePhysioPlanBody,
  updatePregnancyBody,
} from './specialty.schemas.ts';
import { specialtyService as s } from './specialty.service.ts';

export const specialtyController = {
  listPregnancies: validate({ query: listPregnanciesQuery }, async (req, res) => {
    res.json(await s.listPregnancies(authed(req.ctx), req.valid.query));
  }),
  getPregnancy: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await s.getPregnancy(authed(req.ctx), req.valid.params.id) });
  }),
  createPregnancy: validate({ body: createPregnancyBody }, async (req, res) => {
    res.status(201).json({ data: await s.createPregnancy(authed(req.ctx), req.valid.body) });
  }),
  updatePregnancy: validate({ params: idParams, body: updatePregnancyBody }, async (req, res) => {
    res.json({ data: await s.updatePregnancy(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  markPregnancyError: validate({ params: idParams, body: markErrorBody }, async (req, res) => {
    res.json({ data: await s.markPregnancyError(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  addVisit: validate({ params: idParams, body: createVisitBody }, async (req, res) => {
    res.status(201).json({ data: await s.addVisit(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  markVisitError: validate({ params: childParams, body: markErrorBody }, async (req, res) => {
    res.json({ data: await s.markVisitError(authed(req.ctx), req.valid.params.id, req.valid.params.childId, req.valid.body) });
  }),

  listDialysis: validate({ query: listDialysisQuery }, async (req, res) => {
    res.json(await s.listDialysis(authed(req.ctx), req.valid.query));
  }),
  getDialysis: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await s.getDialysis(authed(req.ctx), req.valid.params.id) });
  }),
  createDialysis: validate({ body: createDialysisBody }, async (req, res) => {
    res.status(201).json({ data: await s.createDialysis(authed(req.ctx), req.valid.body) });
  }),
  markDialysisError: validate({ params: idParams, body: markErrorBody }, async (req, res) => {
    res.json({ data: await s.markDialysisError(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listPlans: validate({ query: listPhysioPlansQuery }, async (req, res) => {
    res.json(await s.listPlans(authed(req.ctx), req.valid.query));
  }),
  getPlan: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await s.getPlan(authed(req.ctx), req.valid.params.id) });
  }),
  createPlan: validate({ body: createPhysioPlanBody }, async (req, res) => {
    res.status(201).json({ data: await s.createPlan(authed(req.ctx), req.valid.body) });
  }),
  updatePlan: validate({ params: idParams, body: updatePhysioPlanBody }, async (req, res) => {
    res.json({ data: await s.updatePlan(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  markPlanError: validate({ params: idParams, body: markErrorBody }, async (req, res) => {
    res.json({ data: await s.markPlanError(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  addSession: validate({ params: idParams, body: createPhysioSessionBody }, async (req, res) => {
    res.status(201).json({ data: await s.addSession(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  markSessionError: validate({ params: childParams, body: markErrorBody }, async (req, res) => {
    res.json({ data: await s.markSessionError(authed(req.ctx), req.valid.params.id, req.valid.params.childId, req.valid.body) });
  }),
};
