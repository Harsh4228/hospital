import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import {
  cancelRequestBody,
  createDonationBody,
  createDonorBody,
  createRequestBody,
  crossmatchBody,
  discardUnitBody,
  idParams,
  issueBody,
  listDonationsQuery,
  listDonorsQuery,
  listRequestsQuery,
  listUnitsQuery,
  reactionBody,
  screenDonationBody,
  updateDonorBody,
} from './bloodbank.schemas.ts';
import { bloodbankService as s } from './bloodbank.service.ts';

export const bloodbankController = {
  stock: validate({}, async (req, res) => {
    res.json({ data: await s.stock(authed(req.ctx)) });
  }),

  listDonors: validate({ query: listDonorsQuery }, async (req, res) => {
    res.json(await s.listDonors(authed(req.ctx), req.valid.query));
  }),

  getDonor: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await s.getDonor(authed(req.ctx), req.valid.params.id) });
  }),

  registerDonor: validate({ body: createDonorBody }, async (req, res) => {
    res.status(201).json({ data: await s.registerDonor(authed(req.ctx), req.valid.body) });
  }),

  updateDonor: validate({ params: idParams, body: updateDonorBody }, async (req, res) => {
    res.json({ data: await s.updateDonor(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listDonations: validate({ query: listDonationsQuery }, async (req, res) => {
    res.json(await s.listDonations(authed(req.ctx), req.valid.query));
  }),

  getDonation: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await s.getDonation(authed(req.ctx), req.valid.params.id) });
  }),

  recordDonation: validate({ body: createDonationBody }, async (req, res) => {
    res.status(201).json({ data: await s.recordDonation(authed(req.ctx), req.valid.body) });
  }),

  screenDonation: validate({ params: idParams, body: screenDonationBody }, async (req, res) => {
    res.json({ data: await s.screenDonation(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listUnits: validate({ query: listUnitsQuery }, async (req, res) => {
    res.json(await s.listUnits(authed(req.ctx), req.valid.query));
  }),

  discardUnit: validate({ params: idParams, body: discardUnitBody }, async (req, res) => {
    res.json({ data: await s.discardUnit(authed(req.ctx), req.valid.params.id, req.valid.body.version, req.valid.body.reason) });
  }),

  listRequests: validate({ query: listRequestsQuery }, async (req, res) => {
    res.json(await s.listRequests(authed(req.ctx), req.valid.query));
  }),

  getRequest: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await s.getRequest(authed(req.ctx), req.valid.params.id) });
  }),

  createRequest: validate({ body: createRequestBody }, async (req, res) => {
    res.status(201).json({ data: await s.createRequest(authed(req.ctx), req.valid.body) });
  }),

  cancelRequest: validate({ params: idParams, body: cancelRequestBody }, async (req, res) => {
    res.json({ data: await s.cancelRequest(authed(req.ctx), req.valid.params.id, req.valid.body.version, req.valid.body.reason) });
  }),

  crossmatch: validate({ params: idParams, body: crossmatchBody }, async (req, res) => {
    res.status(201).json({ data: await s.crossmatch(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  issue: validate({ params: idParams, body: issueBody }, async (req, res) => {
    res.json({ data: await s.issue(authed(req.ctx), req.valid.params.id, req.valid.body.version, req.valid.body.unitId) });
  }),

  recordReaction: validate({ params: idParams, body: reactionBody }, async (req, res) => {
    res.status(201).json({ data: await s.recordReaction(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
};
