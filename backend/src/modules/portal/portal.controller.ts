import type { CookieOptions } from 'express';
import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import { env } from '../../config/env.ts';
import { createLinkBody, idParams, listLinksQuery, verifyBody } from './portal.schemas.ts';
import { PORTAL_SESSION_MINUTES, portalService } from './portal.service.ts';

// The patient's view, separate from staff cookies and sent only to the portal's own endpoints.
export const PORTAL_COOKIE = 'hs_portal';
const cookie: CookieOptions = { httpOnly: true, secure: env.COOKIE_SECURE, sameSite: 'strict', path: '/api/v1/public/portal' };

export const portalController = {
  listLinks: validate({ query: listLinksQuery }, async (req, res) => {
    res.json({ data: await portalService.listLinks(authed(req.ctx), req.valid.query.patientId) });
  }),

  createLink: validate({ body: createLinkBody }, async (req, res) => {
    res.status(201).json({ data: await portalService.createLink(authed(req.ctx), req.valid.body.patientId) });
  }),

  revokeLink: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await portalService.revokeLink(authed(req.ctx), req.valid.params.id) });
  }),

  verify: validate({ body: verifyBody }, async (req, res) => {
    const { session, firstName } = await portalService.verify(req.ctx, req.valid.body);
    res.cookie(PORTAL_COOKIE, session, { ...cookie, maxAge: PORTAL_SESSION_MINUTES * 60_000 });
    res.json({ data: { firstName } });
  }),

  me: validate({}, async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ data: await portalService.view(req.ctx, req.cookies?.[PORTAL_COOKIE] as string | undefined) });
  }),

  logout: validate({}, async (_req, res) => {
    res.clearCookie(PORTAL_COOKIE, cookie);
    res.status(204).end();
  }),
};
