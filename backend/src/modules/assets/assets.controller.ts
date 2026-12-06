import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import {
  assignBreakdownBody,
  calibrationParams,
  condemnBody,
  createAssetBody,
  createScheduleBody,
  dueQuery,
  idParams,
  listAssetsQuery,
  listBreakdownsQuery,
  recordCalibrationBody,
  recordVisitBody,
  reportBreakdownBody,
  resolveBreakdownBody,
  updateAssetBody,
  updateScheduleBody,
} from './assets.schemas.ts';
import { assetsService as s } from './assets.service.ts';

export const assetsController = {
  listAssets: validate({ query: listAssetsQuery }, async (req, res) => {
    res.json(await s.listAssets(authed(req.ctx), req.valid.query));
  }),

  getAsset: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await s.getAsset(authed(req.ctx), req.valid.params.id) });
  }),

  createAsset: validate({ body: createAssetBody }, async (req, res) => {
    res.status(201).json({ data: await s.createAsset(authed(req.ctx), req.valid.body) });
  }),

  updateAsset: validate({ params: idParams, body: updateAssetBody }, async (req, res) => {
    res.json({ data: await s.updateAsset(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  condemnAsset: validate({ params: idParams, body: condemnBody }, async (req, res) => {
    res.json({ data: await s.condemnAsset(authed(req.ctx), req.valid.params.id, req.valid.body.version, req.valid.body.reason) });
  }),

  listDue: validate({ query: dueQuery }, async (req, res) => {
    res.json(await s.listDue(authed(req.ctx), req.valid.query));
  }),

  createSchedule: validate({ params: idParams, body: createScheduleBody }, async (req, res) => {
    res.status(201).json({ data: await s.createSchedule(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  updateSchedule: validate({ params: idParams, body: updateScheduleBody }, async (req, res) => {
    res.json({ data: await s.updateSchedule(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  recordVisit: validate({ params: idParams, body: recordVisitBody }, async (req, res) => {
    res.status(201).json({ data: await s.recordVisit(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listBreakdowns: validate({ query: listBreakdownsQuery }, async (req, res) => {
    res.json(await s.listBreakdowns(authed(req.ctx), req.valid.query));
  }),

  reportBreakdown: validate({ body: reportBreakdownBody }, async (req, res) => {
    res.status(201).json({ data: await s.reportBreakdown(authed(req.ctx), req.valid.body) });
  }),

  assignBreakdown: validate({ params: idParams, body: assignBreakdownBody }, async (req, res) => {
    res.json({ data: await s.assignBreakdown(authed(req.ctx), req.valid.params.id, req.valid.body.version, req.valid.body.assignedTo) });
  }),

  resolveBreakdown: validate({ params: idParams, body: resolveBreakdownBody }, async (req, res) => {
    res.json({ data: await s.resolveBreakdown(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  // multipart/form-data: the calibration fields, and an optional certificate file "file".
  recordCalibration: validate({ params: idParams, body: recordCalibrationBody }, async (req, res) => {
    res.status(201).json({ data: await s.recordCalibration(authed(req.ctx), req.valid.params.id, req.valid.body, req.file) });
  }),

  openCertificate: validate({ params: calibrationParams }, async (req, res) => {
    const file = await s.openCertificate(authed(req.ctx), req.valid.params.id, req.valid.params.calibrationId);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Length', String(file.sizeBytes));
    res.setHeader('Content-Disposition', `inline; filename="${file.fileName}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    file.stream.pipe(res);
  }),
};
