import { createHash, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { auditService } from '../../audit/index.ts';
import { AppError, notFound } from '../../common/errors.ts';
import type { AuthedContext, RequestContext } from '../../common/request-context.ts';
import { env } from '../../config/env.ts';
import { prisma } from '../../database/client.ts';
import type { PortalLink } from '../../database/generated/client.ts';
import { appointmentsService } from '../appointments/index.ts';
import { usersService } from '../auth/index.ts';
import { billingService } from '../billing/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { portalRepository as repo } from './portal.repository.ts';

export const MAX_FAILED_ATTEMPTS = 5;
export const PORTAL_SESSION_MINUTES = 30;
const AUDIENCE = 'hospital-portal';
const ISSUER = 'hospital-api';

type Status = 'ACTIVE' | 'EXPIRED' | 'REVOKED' | 'LOCKED';

export function linkStatus(link: Pick<PortalLink, 'revokedAt' | 'lockedAt' | 'expiresAt'>, now = new Date()): Status {
  if (link.revokedAt) return 'REVOKED';
  if (link.lockedAt) return 'LOCKED';
  if (link.expiresAt.getTime() <= now.getTime()) return 'EXPIRED';
  return 'ACTIVE';
}

const linkEnded = () => new AppError(410, 'LINK_EXPIRED', 'This link has expired or was switched off. Ask the hospital for a new one.');
const sessionEnded = () => new AppError(401, 'PORTAL_SESSION_ENDED', 'Your view has closed. Open the link from the hospital again.');

// The patient is not a staff user. Their actions are audited as the patient, and the reads run
// in the link's hospital and branch, with no permissions of their own.
function linkContext(request: RequestContext, link: PortalLink): AuthedContext {
  return {
    ...request,
    user: { id: link.createdBy ?? link.id, name: 'Patient (shared link)', hospitalId: link.hospitalId, branchId: link.branchId, roleIds: [], permissions: new Set(), mustChangePassword: false },
  };
}

export const patientActor = (link: PortalLink) => ({ id: null, name: 'Patient (shared link)', hospitalId: link.hospitalId, branchId: link.branchId });

function toLink(link: PortalLink, names: Map<string, string>) {
  return {
    id: link.id,
    status: linkStatus(link),
    expiresAt: link.expiresAt,
    lastOpenedAt: link.lastOpenedAt,
    openCount: link.openCount,
    createdAt: link.createdAt,
    createdBy: link.createdBy ? { id: link.createdBy, name: names.get(link.createdBy) ?? null } : null,
    revokedAt: link.revokedAt,
  };
}

const digits = (phone: string) => phone.replace(/\D/g, '');
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export function signPortalSession(linkId: string) {
  return jwt.sign({}, env.JWT_ACCESS_SECRET, { subject: linkId, audience: AUDIENCE, issuer: ISSUER, algorithm: 'HS256', expiresIn: PORTAL_SESSION_MINUTES * 60 });
}

export function verifyPortalSession(token: string | undefined) {
  if (!token) return null;
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { audience: AUDIENCE, issuer: ISSUER, algorithms: ['HS256'] });
    return typeof payload === 'object' && typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

// The open portal session: its link and a context that reads in the link's branch. Switching a
// link off (or it expiring) ends open sessions at once.
export async function portalSession(request: RequestContext, sessionToken: string | undefined) {
  const linkId = verifyPortalSession(sessionToken);
  if (!linkId) throw sessionEnded();
  const link = await repo.findById(linkId);
  if (!link || linkStatus(link) !== 'ACTIVE') throw sessionEnded();
  return { link, ctx: linkContext(request, link) };
}

export const portalService = {
  // ---- Staff: share and switch off ----

  async listLinks(ctx: AuthedContext, patientId: string) {
    await patientsService.brief(ctx, patientId);
    const rows = await repo.listForPatient(ctx.user.branchId, patientId);
    const names = await usersService.names(ctx, rows.map((r) => r.createdBy));
    return rows.map((r) => toLink(r, names));
  },

  // The token is random (256 bits), returned once, and kept only as a hash.
  async createLink(ctx: AuthedContext, patientId: string) {
    const patient = await patientsService.brief(ctx, patientId);
    const token = randomBytes(32).toString('base64url');
    const link = await prisma.$transaction(async (tx) => {
      const created = await repo.create(
        {
          hospitalId: ctx.user.hospitalId,
          branchId: ctx.user.branchId,
          patientId,
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + env.PORTAL_LINK_DAYS * 86_400_000),
          createdBy: ctx.user.id,
          updatedBy: ctx.user.id,
        },
        tx,
      );
      await auditService.record(
        ctx,
        { action: 'create', entity: 'portal_link', entityId: created.id, patientId, summary: `Shared a ${env.PORTAL_LINK_DAYS}-day link with ${patient.fullName} (${patient.mrn}) to see their bills and appointments` },
        tx,
      );
      return created;
    });
    return { ...toLink(link, new Map([[ctx.user.id, ctx.user.name]])), token };
  },

  async revokeLink(ctx: AuthedContext, id: string) {
    const link = await prisma.$transaction(async (tx) => {
      const before = await repo.find(ctx.user.branchId, id, tx);
      if (!before) throw notFound('Link');
      if (before.revokedAt) return before;
      const after = await repo.update(id, { revokedAt: new Date(), revokedBy: ctx.user.id, updatedBy: ctx.user.id }, tx);
      await auditService.record(ctx, { action: 'update', entity: 'portal_link', entityId: id, patientId: before.patientId, summary: 'Switched off a link shared with the patient' }, tx);
      return after;
    });
    const names = await usersService.names(ctx, [link.createdBy]);
    return toLink(link, names);
  },

  // ---- Patient: open the link, then read ----

  // The patient proves who they are with their date of birth and the last 4 digits of their
  // phone. Five wrong tries lock the link for good; staff can share a new one.
  async verify(request: RequestContext, input: { token: string; dateOfBirth: string; phoneLast4: string }) {
    const link = await repo.findByTokenHash(hashToken(input.token));
    if (!link) throw linkEnded();
    const status = linkStatus(link);
    if (status === 'LOCKED') throw new AppError(423, 'LINK_LOCKED', 'This link is locked after too many wrong tries. Ask the hospital for a new one.');
    if (status !== 'ACTIVE') throw linkEnded();

    const ctx = linkContext(request, link);
    const patient = await patientsService.brief(ctx, link.patientId).catch(() => null);
    if (!patient) throw linkEnded();
    const matches = patient.dateOfBirth === input.dateOfBirth && digits(patient.phone).slice(-4) === input.phoneLast4;

    if (!matches) {
      const updated = await repo.recordFailure(link.id, MAX_FAILED_ATTEMPTS);
      await auditService.record(ctx, {
        action: 'login_failed',
        entity: 'portal_link',
        entityId: link.id,
        patientId: link.patientId,
        summary: updated.lockedAt ? 'Shared link locked after too many wrong tries' : 'Wrong details given to open a shared link',
        actor: patientActor(link),
      });
      if (updated.lockedAt) throw new AppError(423, 'LINK_LOCKED', 'This link is locked after too many wrong tries. Ask the hospital for a new one.');
      throw new AppError(401, 'DETAILS_DO_NOT_MATCH', 'The date of birth or phone digits do not match our records.');
    }

    await repo.recordOpen(link.id);
    await auditService.record(ctx, { action: 'login', entity: 'portal_link', entityId: link.id, patientId: link.patientId, summary: 'Patient opened a shared link', actor: patientActor(link) });
    return { session: signPortalSession(link.id), firstName: patient.firstName };
  },

  async view(request: RequestContext, sessionToken: string | undefined) {
    const { link, ctx } = await portalSession(request, sessionToken);
    const [patient, hospital, money, appointments] = await Promise.all([
      patientsService.brief(ctx, link.patientId),
      settingsService.getHospitalSummary(link.hospitalId),
      billingService.portalView(ctx, link.patientId),
      appointmentsService.portalView(ctx, link.patientId),
    ]);
    await auditService.record(ctx, {
      action: 'read',
      entity: 'portal_link',
      entityId: link.id,
      patientId: link.patientId,
      summary: `Patient viewed their bills and appointments (${patient.mrn}) through a shared link`,
      actor: patientActor(link),
    });
    return {
      hospital: { name: hospital.name, timezone: hospital.timezone, currency: hospital.currency },
      patient: { fullName: patient.fullName, mrn: patient.mrn },
      ...money,
      appointments,
      linkExpiresAt: link.expiresAt,
    };
  },
};
