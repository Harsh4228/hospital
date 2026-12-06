import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import {
  capaParams,
  conductAuditBody,
  createCapaBody,
  createChecklistBody,
  createIndicatorBody,
  idParams,
  indicatorValuesQuery,
  listAuditsQuery,
  listChecklistsQuery,
  listIncidentsQuery,
  listIndicatorsQuery,
  recordValueBody,
  reportIncidentBody,
  updateCapaBody,
  updateChecklistBody,
  updateIncidentBody,
  updateIndicatorBody,
} from './quality.schemas.ts';
import { qualityService as s } from './quality.service.ts';

export const qualityController = {
  dashboard: validate({}, async (req, res) => {
    res.json({ data: await s.dashboard(authed(req.ctx)) });
  }),

  reportIncident: validate({ body: reportIncidentBody }, async (req, res) => {
    res.status(201).json({ data: await s.reportIncident(authed(req.ctx), req.valid.body) });
  }),
  listIncidents: validate({ query: listIncidentsQuery }, async (req, res) => {
    res.json(await s.listIncidents(authed(req.ctx), req.valid.query));
  }),
  getIncident: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await s.getIncident(authed(req.ctx), req.valid.params.id) });
  }),
  updateIncident: validate({ params: idParams, body: updateIncidentBody }, async (req, res) => {
    res.json({ data: await s.updateIncident(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  addCapa: validate({ params: idParams, body: createCapaBody }, async (req, res) => {
    res.status(201).json({ data: await s.addCapa(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  updateCapa: validate({ params: capaParams, body: updateCapaBody }, async (req, res) => {
    res.json({ data: await s.setCapaDone(authed(req.ctx), req.valid.params.id, req.valid.params.capaId, req.valid.body.version, req.valid.body.done) });
  }),

  listIndicators: validate({ query: listIndicatorsQuery }, async (req, res) => {
    res.json(await s.listIndicators(authed(req.ctx), req.valid.query));
  }),
  createIndicator: validate({ body: createIndicatorBody }, async (req, res) => {
    res.status(201).json({ data: await s.createIndicator(authed(req.ctx), req.valid.body) });
  }),
  getIndicator: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await s.getIndicator(authed(req.ctx), req.valid.params.id) });
  }),
  updateIndicator: validate({ params: idParams, body: updateIndicatorBody }, async (req, res) => {
    res.json({ data: await s.updateIndicator(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  indicatorValues: validate({ params: idParams, query: indicatorValuesQuery }, async (req, res) => {
    res.json({ data: await s.indicatorValues(authed(req.ctx), req.valid.params.id, req.valid.query) });
  }),
  recordValue: validate({ params: idParams, body: recordValueBody }, async (req, res) => {
    res.status(201).json({ data: await s.recordValue(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listChecklists: validate({ query: listChecklistsQuery }, async (req, res) => {
    res.json(await s.listChecklists(authed(req.ctx), req.valid.query));
  }),
  createChecklist: validate({ body: createChecklistBody }, async (req, res) => {
    res.status(201).json({ data: await s.createChecklist(authed(req.ctx), req.valid.body) });
  }),
  getChecklist: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await s.getChecklist(authed(req.ctx), req.valid.params.id) });
  }),
  updateChecklist: validate({ params: idParams, body: updateChecklistBody }, async (req, res) => {
    res.json({ data: await s.updateChecklist(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listAudits: validate({ query: listAuditsQuery }, async (req, res) => {
    res.json(await s.listAudits(authed(req.ctx), req.valid.query));
  }),
  conductAudit: validate({ body: conductAuditBody }, async (req, res) => {
    res.status(201).json({ data: await s.conductAudit(authed(req.ctx), req.valid.body) });
  }),
  getAudit: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await s.getAudit(authed(req.ctx), req.valid.params.id) });
  }),
};
