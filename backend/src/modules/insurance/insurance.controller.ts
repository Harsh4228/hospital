import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import {
  claimTransitionBody,
  createClaimBody,
  createPayerBody,
  createPolicyBody,
  createPreauthBody,
  enhancementBody,
  enhancementDecisionBody,
  enhancementParams,
  idParams,
  listClaimsQuery,
  listPayersQuery,
  listPoliciesQuery,
  listPreauthsQuery,
  preauthTransitionBody,
  settleClaimBody,
  updatePayerBody,
  updatePolicyBody,
  uploadDocumentBody,
} from './insurance.schemas.ts';
import { insuranceService as s } from './insurance.service.ts';

export const insuranceController = {
  listPayers: validate({ query: listPayersQuery }, async (req, res) => {
    res.json(await s.listPayers(authed(req.ctx), req.valid.query));
  }),
  createPayer: validate({ body: createPayerBody }, async (req, res) => {
    res.status(201).json({ data: await s.createPayer(authed(req.ctx), req.valid.body) });
  }),
  updatePayer: validate({ params: idParams, body: updatePayerBody }, async (req, res) => {
    res.json({ data: await s.updatePayer(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listPolicies: validate({ query: listPoliciesQuery }, async (req, res) => {
    res.json(await s.listPolicies(authed(req.ctx), req.valid.query.patientId));
  }),
  createPolicy: validate({ body: createPolicyBody }, async (req, res) => {
    res.status(201).json({ data: await s.createPolicy(authed(req.ctx), req.valid.body) });
  }),
  updatePolicy: validate({ params: idParams, body: updatePolicyBody }, async (req, res) => {
    res.json({ data: await s.updatePolicy(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listPreauths: validate({ query: listPreauthsQuery }, async (req, res) => {
    res.json(await s.listPreauths(authed(req.ctx), req.valid.query));
  }),
  getPreauth: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await s.getPreauth(authed(req.ctx), req.valid.params.id) });
  }),
  createPreauth: validate({ body: createPreauthBody }, async (req, res) => {
    res.status(201).json({ data: await s.createPreauth(authed(req.ctx), req.valid.body) });
  }),
  transitionPreauth: validate({ params: idParams, body: preauthTransitionBody }, async (req, res) => {
    res.json({ data: await s.transitionPreauth(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  requestEnhancement: validate({ params: idParams, body: enhancementBody }, async (req, res) => {
    res.status(201).json({ data: await s.requestEnhancement(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  decideEnhancement: validate({ params: enhancementParams, body: enhancementDecisionBody }, async (req, res) => {
    res.json({ data: await s.decideEnhancement(authed(req.ctx), req.valid.params.id, req.valid.params.enhancementId, req.valid.body) });
  }),
  uploadPreauthDocument: validate({ params: idParams, body: uploadDocumentBody }, async (req, res) => {
    res.status(201).json({ data: await s.uploadDocument(authed(req.ctx), { preauthId: req.valid.params.id }, req.valid.body, req.file) });
  }),

  listClaims: validate({ query: listClaimsQuery }, async (req, res) => {
    res.json(await s.listClaims(authed(req.ctx), req.valid.query));
  }),
  getClaim: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await s.getClaim(authed(req.ctx), req.valid.params.id) });
  }),
  createClaim: validate({ body: createClaimBody }, async (req, res) => {
    res.status(201).json({ data: await s.createClaim(authed(req.ctx), req.valid.body) });
  }),
  transitionClaim: validate({ params: idParams, body: claimTransitionBody }, async (req, res) => {
    res.json({ data: await s.transitionClaim(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  settleClaim: validate({ params: idParams, body: settleClaimBody }, async (req, res) => {
    res.json({ data: await s.settleClaim(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  uploadClaimDocument: validate({ params: idParams, body: uploadDocumentBody }, async (req, res) => {
    res.status(201).json({ data: await s.uploadDocument(authed(req.ctx), { claimId: req.valid.params.id }, req.valid.body, req.file) });
  }),

  openDocument: validate({ params: idParams }, async (req, res) => {
    const file = await s.openDocument(authed(req.ctx), req.valid.params.id);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Length', String(file.sizeBytes));
    res.setHeader('Content-Disposition', `inline; filename="${file.fileName}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    file.stream.pipe(res);
  }),
};
