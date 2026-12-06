import type { Request } from 'express';
import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import { PORTAL_COOKIE } from './portal.controller.ts';
import { portalExtrasService as s } from './portal-extras.service.ts';
import {
  bookBody,
  cancelBookingBody,
  decideFamilyLinkBody,
  doctorsQuery,
  familyRequestBody,
  feedbackBody,
  forPatientQuery,
  idParams,
  listFamilyLinksQuery,
  listFeedbackQuery,
  slotsQuery,
} from './portal.schemas.ts';

const session = (req: Request) => req.cookies?.[PORTAL_COOKIE] as string | undefined;

export const portalExtrasController = {
  // ---- Patient (portal cookie) ----
  departments: validate({}, async (req, res) => {
    res.json({ data: await s.departments(req.ctx, session(req)) });
  }),
  doctors: validate({ query: doctorsQuery }, async (req, res) => {
    res.json({ data: await s.doctors(req.ctx, session(req), req.valid.query) });
  }),
  slots: validate({ query: slotsQuery }, async (req, res) => {
    res.json({ data: await s.slots(req.ctx, session(req), req.valid.query) });
  }),
  bookings: validate({ query: forPatientQuery }, async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ data: await s.bookings(req.ctx, session(req), req.valid.query.patientId) });
  }),
  book: validate({ body: bookBody }, async (req, res) => {
    res.status(201).json({ data: await s.book(req.ctx, session(req), req.valid.body) });
  }),
  cancelBooking: validate({ params: idParams, body: cancelBookingBody }, async (req, res) => {
    res.json({ data: await s.cancelBooking(req.ctx, session(req), req.valid.params.id, req.valid.body) });
  }),
  labReports: validate({ query: forPatientQuery }, async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ data: await s.labReports(req.ctx, session(req), req.valid.query.patientId) });
  }),
  labReport: validate({ params: idParams, query: forPatientQuery }, async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ data: await s.labReport(req.ctx, session(req), req.valid.params.id, req.valid.query.patientId) });
  }),
  prescriptions: validate({ query: forPatientQuery }, async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ data: await s.prescriptions(req.ctx, session(req), req.valid.query.patientId) });
  }),
  dischargeSummaries: validate({ query: forPatientQuery }, async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ data: await s.dischargeSummaries(req.ctx, session(req), req.valid.query.patientId) });
  }),
  sendFeedback: validate({ body: feedbackBody }, async (req, res) => {
    res.status(201).json({ data: await s.sendFeedback(req.ctx, session(req), req.valid.body) });
  }),
  family: validate({}, async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ data: await s.family(req.ctx, session(req)) });
  }),
  requestFamily: validate({ body: familyRequestBody }, async (req, res) => {
    res.status(201).json({ data: await s.requestFamily(req.ctx, session(req), req.valid.body) });
  }),

  // ---- Staff ----
  listFamilyLinks: validate({ query: listFamilyLinksQuery }, async (req, res) => {
    res.json(await s.listFamilyLinks(authed(req.ctx), req.valid.query));
  }),
  approveFamilyLink: validate({ params: idParams, body: decideFamilyLinkBody }, async (req, res) => {
    res.json({ data: await s.decideFamilyLink(authed(req.ctx), req.valid.params.id, 'APPROVED', req.valid.body) });
  }),
  rejectFamilyLink: validate({ params: idParams, body: decideFamilyLinkBody }, async (req, res) => {
    res.json({ data: await s.decideFamilyLink(authed(req.ctx), req.valid.params.id, 'REJECTED', req.valid.body) });
  }),
  revokeFamilyLink: validate({ params: idParams, body: decideFamilyLinkBody }, async (req, res) => {
    res.json({ data: await s.decideFamilyLink(authed(req.ctx), req.valid.params.id, 'REVOKED', req.valid.body) });
  }),
  listFeedback: validate({ query: listFeedbackQuery }, async (req, res) => {
    res.json(await s.listFeedback(authed(req.ctx), req.valid.query));
  }),
};
