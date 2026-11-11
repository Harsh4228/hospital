import { authed } from '../../common/request-context.ts';
import { idParams, validate } from '../../common/validate.ts';
import {
  createDepartmentBody,
  createServiceBody,
  createTaxBody,
  idFormatParams,
  listDepartmentsQuery,
  listServicesQuery,
  listTaxesQuery,
  logoFileParams,
  updateDepartmentBody,
  updateHospitalBody,
  updateIdFormatBody,
  updateServiceBody,
  updateTaxBody,
} from './settings.schemas.ts';
import { settingsService } from './settings.service.ts';

export const settingsController = {
  getPublicHospital: validate({}, async (_req, res) => {
    // Changes rarely; browsers and proxies may reuse it for five minutes.
    res.set('Cache-Control', 'public, max-age=300');
    res.json({ data: await settingsService.getPublicHospital() });
  }),

  getHospital: validate({}, async (req, res) => {
    res.json({ data: await settingsService.getHospital(authed(req.ctx)) });
  }),

  updateHospital: validate({ body: updateHospitalBody }, async (req, res) => {
    res.json({ data: await settingsService.updateHospital(authed(req.ctx), req.valid.body) });
  }),

  // multipart/form-data with the file in "file" (parsed by multer in the route).
  uploadLogo: validate({}, async (req, res) => {
    res.json({ data: await settingsService.uploadLogo(authed(req.ctx), req.file) });
  }),

  removeLogo: validate({}, async (req, res) => {
    res.json({ data: await settingsService.removeLogo(authed(req.ctx)) });
  }),

  openLogo: validate({ params: logoFileParams }, async (req, res) => {
    const logo = await settingsService.openLogo(req.valid.params.file);
    res.setHeader('Content-Type', logo.mimeType);
    // A new upload gets a new name, so a file never changes once served.
    res.setHeader('Cache-Control', 'public, max-age=86400');
    logo.stream.pipe(res);
  }),

  listDepartments: validate({ query: listDepartmentsQuery }, async (req, res) => {
    res.json(await settingsService.listDepartments(authed(req.ctx), req.valid.query));
  }),

  createDepartment: validate({ body: createDepartmentBody }, async (req, res) => {
    res.status(201).json({ data: await settingsService.createDepartment(authed(req.ctx), req.valid.body) });
  }),

  updateDepartment: validate({ params: idParams, body: updateDepartmentBody }, async (req, res) => {
    res.json({ data: await settingsService.updateDepartment(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listTaxes: validate({ query: listTaxesQuery }, async (req, res) => {
    res.json(await settingsService.listTaxes(authed(req.ctx), req.valid.query));
  }),

  createTax: validate({ body: createTaxBody }, async (req, res) => {
    res.status(201).json({ data: await settingsService.createTax(authed(req.ctx), req.valid.body) });
  }),

  updateTax: validate({ params: idParams, body: updateTaxBody }, async (req, res) => {
    res.json({ data: await settingsService.updateTax(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listServices: validate({ query: listServicesQuery }, async (req, res) => {
    res.json(await settingsService.listServices(authed(req.ctx), req.valid.query));
  }),

  getService: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await settingsService.getService(authed(req.ctx), req.valid.params.id) });
  }),

  createService: validate({ body: createServiceBody }, async (req, res) => {
    res.status(201).json({ data: await settingsService.createService(authed(req.ctx), req.valid.body) });
  }),

  updateService: validate({ params: idParams, body: updateServiceBody }, async (req, res) => {
    res.json({ data: await settingsService.updateService(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listIdFormats: validate({}, async (req, res) => {
    res.json(await settingsService.listIdFormats(authed(req.ctx)));
  }),

  updateIdFormat: validate({ params: idFormatParams, body: updateIdFormatBody }, async (req, res) => {
    res.json({ data: await settingsService.updateIdFormat(authed(req.ctx), req.valid.params.key, req.valid.body) });
  }),
};
