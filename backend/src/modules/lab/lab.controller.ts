import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import {
  cancelLabOrderBody,
  collectSampleBody,
  correctResultBody,
  createLabOrderBody,
  createLabPackageBody,
  createLabTestBody,
  enterResultsBody,
  idParams,
  listLabOrdersQuery,
  listLabPackagesQuery,
  listLabTestsQuery,
  outsourceItemBody,
  receiveOutsourcedBody,
  updateLabPackageBody,
  updateLabTestBody,
  versionBody,
} from './lab.schemas.ts';
import { labService } from './lab.service.ts';

export const labController = {
  listTests: validate({ query: listLabTestsQuery }, async (req, res) => {
    res.json(await labService.listTests(authed(req.ctx), req.valid.query));
  }),

  getTest: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await labService.getTest(authed(req.ctx), req.valid.params.id) });
  }),

  createTest: validate({ body: createLabTestBody }, async (req, res) => {
    res.status(201).json({ data: await labService.createTest(authed(req.ctx), req.valid.body) });
  }),

  updateTest: validate({ params: idParams, body: updateLabTestBody }, async (req, res) => {
    res.json({ data: await labService.updateTest(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listOrders: validate({ query: listLabOrdersQuery }, async (req, res) => {
    res.json(await labService.listOrders(authed(req.ctx), req.valid.query));
  }),

  getOrder: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await labService.getOrder(authed(req.ctx), req.valid.params.id) });
  }),

  createOrder: validate({ body: createLabOrderBody }, async (req, res) => {
    res.status(201).json({ data: await labService.createOrder(authed(req.ctx), req.valid.body) });
  }),

  cancelOrder: validate({ params: idParams, body: cancelLabOrderBody }, async (req, res) => {
    res.json({ data: await labService.cancelOrder(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  collectSample: validate({ params: idParams, body: collectSampleBody }, async (req, res) => {
    res.json({ data: await labService.collectSample(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  enterResults: validate({ params: idParams, body: enterResultsBody }, async (req, res) => {
    res.json({ data: await labService.enterResults(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  verifyOrder: validate({ params: idParams, body: versionBody }, async (req, res) => {
    res.json({ data: await labService.verifyOrder(authed(req.ctx), req.valid.params.id, req.valid.body.version) });
  }),

  correctResult: validate({ params: idParams, body: correctResultBody }, async (req, res) => {
    res.json({ data: await labService.correctResult(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  outsourceItems: validate({ params: idParams, body: outsourceItemBody }, async (req, res) => {
    res.json({ data: await labService.outsourceItems(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  receiveOutsourced: validate({ params: idParams, body: receiveOutsourcedBody }, async (req, res) => {
    res.json({ data: await labService.receiveOutsourced(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listPackages: validate({ query: listLabPackagesQuery }, async (req, res) => {
    res.json(await labService.listPackages(authed(req.ctx), req.valid.query));
  }),

  getPackage: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await labService.getPackage(authed(req.ctx), req.valid.params.id) });
  }),

  createPackage: validate({ body: createLabPackageBody }, async (req, res) => {
    res.status(201).json({ data: await labService.createPackage(authed(req.ctx), req.valid.body) });
  }),

  updatePackage: validate({ params: idParams, body: updateLabPackageBody }, async (req, res) => {
    res.json({ data: await labService.updatePackage(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
};

