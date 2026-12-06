import { randomUUID } from 'node:crypto';
import { auditService, diffChanges } from '../../audit/index.ts';
import { AppError, businessRule, notFound } from '../../common/errors.ts';
import { publish } from '../../common/events.ts';
import { blindIndex, encryptField } from '../../common/field-encryption.ts';
import { detectFileType, fileStorage } from '../../common/file-storage.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { todayIn } from '../../common/time-zone.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { InsuranceDocument, InsurancePayer, InsurancePolicy } from '../../database/generated/client.ts';
import { billingService } from '../billing/index.ts';
import { ipdService } from '../ipd/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { insuranceRepository as repo, type ClaimWithDetail, type PreauthWithDetail } from './insurance.repository.ts';
import type {
  ClaimStatus,
  ClaimTransitionInput,
  CreateClaimInput,
  CreatePayerInput,
  CreatePolicyInput,
  CreatePreauthInput,
  EnhancementDecisionInput,
  EnhancementInput,
  ListClaimsQuery,
  ListPayersQuery,
  ListPreauthsQuery,
  PreauthStatus,
  PreauthTransitionInput,
  SettleClaimInput,
  UpdatePayerInput,
  UpdatePolicyInput,
  UploadDocumentInput,
} from './insurance.schemas.ts';

const DAY = 86_400_000;
const clash = (code: string, message: string) => new AppError(409, code, message);
const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });
const dayDate = (day: string) => new Date(`${day}T00:00:00Z`);
const isoDay = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);
const rupees = (minor: number) => `Rs ${(minor / 100).toFixed(2)}`;

export interface UploadedFile {
  buffer: Buffer;
  originalname: string;
  size: number;
}

// ---- Rules -------------------------------------------------------------------------------------

// Which status a pre-auth may move to from where it is.
export const PREAUTH_MOVES: Record<PreauthStatus, PreauthStatus[]> = {
  DRAFT: ['SUBMITTED'],
  SUBMITTED: ['QUERY', 'APPROVED', 'PARTIALLY_APPROVED', 'REJECTED'],
  // Answering a query sends it back to the payer.
  QUERY: ['SUBMITTED', 'APPROVED', 'PARTIALLY_APPROVED', 'REJECTED'],
  APPROVED: [],
  PARTIALLY_APPROVED: [],
  REJECTED: [],
};

export const CLAIM_MOVES: Record<ClaimStatus, ClaimStatus[]> = {
  SUBMITTED: ['QUERY', 'REJECTED', 'SETTLED', 'PARTIALLY_SETTLED'],
  QUERY: ['SUBMITTED', 'REJECTED', 'SETTLED', 'PARTIALLY_SETTLED'],
  SETTLED: [],
  PARTIALLY_SETTLED: [],
  REJECTED: [],
};

const OPEN_CLAIM: ClaimStatus[] = ['SUBMITTED', 'QUERY'];

// Days a claim has waited on the payer (open) or took to close.
export function claimAgeDays(submittedAt: Date, closedAt: Date | null, now: Date) {
  return Math.max(0, Math.floor(((closedAt ?? now).getTime() - submittedAt.getTime()) / DAY));
}

// Settled + TDS + disallowed cannot exceed what was claimed. Fully settled only when nothing was
// disallowed and the three add up to the claim.
export function settlementStatus(claimedMinor: number, s: { settledMinor: number; tdsMinor: number; disallowedMinor: number }): ClaimStatus {
  const accounted = s.settledMinor + s.tdsMinor + s.disallowedMinor;
  if (accounted > claimedMinor) {
    throw businessRule('SETTLEMENT_TOO_HIGH', `Settled, TDS and disallowed add up to ${rupees(accounted)}, more than the ${rupees(claimedMinor)} claimed.`);
  }
  return s.disallowedMinor === 0 && accounted === claimedMinor ? 'SETTLED' : 'PARTIALLY_SETTLED';
}

// ---- Shapes ------------------------------------------------------------------------------------

type PayerRef = { id: string; name: string; code: string; kind: string } | null;
type PatientRef = { id: string; mrn: string; fullName: string };

const payerRef = (p: InsurancePayer | undefined): PayerRef => (p ? { id: p.id, name: p.name, code: p.code, kind: p.kind } : null);

function toPayer(p: InsurancePayer) {
  return { id: p.id, kind: p.kind, name: p.name, code: p.code, contactName: p.contactName, phone: p.phone, email: p.email, isActive: p.isActive, version: p.version };
}

function toPolicy(p: InsurancePolicy, payers: Map<string, InsurancePayer>, today: string) {
  return {
    id: p.id,
    patientId: p.patientId,
    insurer: payerRef(payers.get(p.insurerId)),
    tpa: p.tpaId ? payerRef(payers.get(p.tpaId)) : null,
    // Only the last 4 characters ever leave the server.
    policyNumberLast4: p.policyNumberLast4,
    memberId: p.memberId,
    sumInsuredMinor: p.sumInsuredMinor,
    validFrom: isoDay(p.validFrom)!,
    validTo: isoDay(p.validTo)!,
    inForce: p.isActive && isoDay(p.validFrom)! <= today && isoDay(p.validTo)! >= today,
    relationship: p.relationship,
    primaryHolderName: p.primaryHolderName,
    isActive: p.isActive,
    version: p.version,
  };
}

function toDocument(d: InsuranceDocument) {
  return { id: d.id, title: d.title, fileName: d.fileName, mimeType: d.mimeType, sizeBytes: d.sizeBytes, createdAt: d.createdAt };
}

function toPreauth(r: PreauthWithDetail, patient: PatientRef | undefined, payers: Map<string, InsurancePayer>) {
  return {
    id: r.id,
    preauthNumber: r.preauthNumber,
    patient: patient ?? { id: r.patientId, mrn: '', fullName: 'Unknown patient' },
    policy: { id: r.policy.id, policyNumberLast4: r.policy.policyNumberLast4, insurer: payerRef(payers.get(r.policy.insurerId)), tpa: r.policy.tpaId ? payerRef(payers.get(r.policy.tpaId)) : null, sumInsuredMinor: r.policy.sumInsuredMinor },
    admissionId: r.admissionId,
    admissionNumber: r.admissionNumber,
    diagnosis: r.diagnosis,
    plannedProcedure: r.plannedProcedure,
    requestedMinor: r.requestedMinor,
    approvedMinor: r.approvedMinor,
    status: r.status,
    payerReference: r.payerReference,
    queryNote: r.queryNote,
    decisionNote: r.decisionNote,
    submittedAt: r.submittedAt,
    decidedAt: r.decidedAt,
    createdAt: r.createdAt,
    enhancements: r.enhancements.map((e) => ({
      id: e.id,
      requestedMinor: e.requestedMinor,
      reason: e.reason,
      status: e.status,
      approvedMinor: e.approvedMinor,
      decidedAt: e.decidedAt,
      decisionNote: e.decisionNote,
      createdAt: e.createdAt,
    })),
    documents: r.documents.map(toDocument),
    version: r.version,
  };
}

function toClaim(c: ClaimWithDetail, patient: PatientRef | undefined, payers: Map<string, InsurancePayer>, now: Date) {
  return {
    id: c.id,
    claimNumber: c.claimNumber,
    patient: patient ?? { id: c.patientId, mrn: '', fullName: 'Unknown patient' },
    policy: { id: c.policy.id, policyNumberLast4: c.policy.policyNumberLast4, insurer: payerRef(payers.get(c.policy.insurerId)), tpa: c.policy.tpaId ? payerRef(payers.get(c.policy.tpaId)) : null, sumInsuredMinor: c.policy.sumInsuredMinor },
    preauth: c.preauth ? { id: c.preauth.id, preauthNumber: c.preauth.preauthNumber, approvedMinor: c.preauth.approvedMinor } : null,
    billId: c.billId,
    billNumber: c.billNumber,
    billTotalMinor: c.billTotalMinor,
    claimedMinor: c.claimedMinor,
    status: c.status,
    submittedAt: c.submittedAt,
    ageDays: claimAgeDays(c.submittedAt, c.closedAt, now),
    queryNote: c.queryNote,
    settledMinor: c.settledMinor,
    tdsMinor: c.tdsMinor,
    disallowedMinor: c.disallowedMinor,
    disallowanceReason: c.disallowanceReason,
    settledOn: isoDay(c.settledOn),
    settlementReference: c.settlementReference,
    rejectionReason: c.rejectionReason,
    closedAt: c.closedAt,
    documents: c.documents.map(toDocument),
    version: c.version,
  };
}

async function payersFor(ctx: AuthedContext, policies: InsurancePolicy[]) {
  const rows = await repo.payersByIds(ctx.user.hospitalId, policies.flatMap((p) => [p.insurerId, ...(p.tpaId ? [p.tpaId] : [])]));
  return new Map(rows.map((r) => [r.id, r]));
}

async function presentPreauths(ctx: AuthedContext, rows: PreauthWithDetail[]) {
  const [patients, payers] = await Promise.all([patientsService.briefs(ctx, rows.map((r) => r.patientId)), payersFor(ctx, rows.map((r) => r.policy))]);
  return rows.map((r) => toPreauth(r, patients.get(r.patientId), payers));
}

async function presentClaims(ctx: AuthedContext, rows: ClaimWithDetail[]) {
  const [patients, payers] = await Promise.all([patientsService.briefs(ctx, rows.map((r) => r.patientId)), payersFor(ctx, rows.map((r) => r.policy))]);
  const now = new Date();
  return rows.map((r) => toClaim(r, patients.get(r.patientId), payers, now));
}

const presentPreauth = async (ctx: AuthedContext, row: PreauthWithDetail) => (await presentPreauths(ctx, [row]))[0]!;
const presentClaim = async (ctx: AuthedContext, row: ClaimWithDetail) => (await presentClaims(ctx, [row]))[0]!;

async function today(ctx: AuthedContext) {
  const { timezone } = await settingsService.getHospitalSummary(ctx.user.hospitalId);
  return todayIn(timezone);
}

async function payerOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findPayer(ctx.user.hospitalId, id, db);
  if (!row) throw notFound('Payer');
  return row;
}

async function policyOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findPolicy(ctx.user.hospitalId, id, db);
  if (!row) throw notFound('Policy');
  return row;
}

async function preauthOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findPreauth(ctx.user.branchId, id, db);
  if (!row) throw notFound('Pre-authorisation');
  return row;
}

async function claimOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findClaim(ctx.user.branchId, id, db);
  if (!row) throw notFound('Claim');
  return row;
}

// The insurer must be an active INSURER; the TPA an active TPA.
async function assertPolicyPayers(ctx: AuthedContext, insurerId: string, tpaId: string | null, db: Db) {
  const insurer = await payerOrThrow(ctx, insurerId, db);
  if (insurer.kind !== 'INSURER' || !insurer.isActive) throw businessRule('INVALID_INSURER', `${insurer.name} is not an active insurer.`);
  if (tpaId) {
    const tpa = await payerOrThrow(ctx, tpaId, db);
    if (tpa.kind !== 'TPA' || !tpa.isActive) throw businessRule('INVALID_TPA', `${tpa.name} is not an active TPA.`);
  }
}

const policyHash = (insurerId: string, number: string) => blindIndex(`${insurerId}:${number}`);

function safeFileName(name: string, extension: string) {
  const base = name.replace(/\.[^.]*$/, '').replace(/[^\w\- ]+/g, '').trim().slice(0, 80) || 'document';
  return `${base}.${extension}`;
}

export const insuranceService = {
  // ---- Payers (insurers, TPAs, corporates, schemes) --------------------------------------------

  async listPayers(ctx: AuthedContext, query: ListPayersQuery) {
    const { rows, total } = await repo.listPayers(ctx.user.hospitalId, query);
    return toPage(rows.map(toPayer), total, query);
  },

  async createPayer(ctx: AuthedContext, input: CreatePayerInput) {
    const row = await prisma.$transaction(async (tx) => {
      if (await repo.findPayerByCode(ctx.user.hospitalId, input.code, tx)) throw clash('DUPLICATE_CODE', `Code ${input.code} is already used.`);
      const created = await repo.createPayer({ ...scope(ctx), ...stamp(ctx), ...input }, tx);
      await auditService.record(ctx, { action: 'create', entity: 'insurance_payer', entityId: created.id, summary: `Added ${input.kind.toLowerCase()} ${input.name} (${input.code})` }, tx);
      return created;
    });
    return toPayer(row);
  },

  async updatePayer(ctx: AuthedContext, id: string, input: UpdatePayerInput) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await payerOrThrow(ctx, id, tx);
      assertVersion('payer', before, input.version);
      if (input.code !== before.code) {
        const same = await repo.findPayerByCode(ctx.user.hospitalId, input.code, tx);
        if (same && same.id !== id) throw clash('DUPLICATE_CODE', `Code ${input.code} is already used.`);
      }
      const { version, ...changes } = input;
      const after = await repo.updatePayer(id, { ...changes, updatedBy: ctx.user.id }, version, tx);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'insurance_payer', entityId: id, summary: `Updated payer ${after.name}`, changes: diffChanges(before, after, ['kind', 'name', 'code', 'contactName', 'phone', 'email', 'isActive'] as const) },
        tx,
      );
      return after;
    });
    return toPayer(row);
  },

  // ---- Policies --------------------------------------------------------------------------------

  // A patient's policies, with the insurance card the front desk entered at registration
  // (patients module) for reference.
  async listPolicies(ctx: AuthedContext, patientId: string) {
    const patient = await patientsService.brief(ctx, patientId);
    const rows = await repo.policiesOfPatient(ctx.user.hospitalId, patientId);
    const [payers, day] = await Promise.all([payersFor(ctx, rows), today(ctx)]);
    await auditService.record(ctx, { action: 'read', entity: 'insurance_policy', entityId: patientId, patientId, summary: `Viewed insurance policies of ${patient.fullName} (${patient.mrn})` });
    return {
      data: rows.map((r) => toPolicy(r, payers, day)),
      registration: { category: patient.category, insurerName: patient.insurerName, corporateName: patient.corporateName },
    };
  },

  async createPolicy(ctx: AuthedContext, input: CreatePolicyInput) {
    const patient = await patientsService.brief(ctx, input.patientId);
    const day = await today(ctx);
    const row = await prisma.$transaction(async (tx) => {
      await assertPolicyPayers(ctx, input.insurerId, input.tpaId, tx);
      const hash = policyHash(input.insurerId, input.policyNumber);
      const same = await repo.findActivePolicyByHash(ctx.user.hospitalId, hash, tx);
      if (same && same.patientId === patient.id) throw clash('DUPLICATE_POLICY', 'This patient already has this policy on file.');
      const created = await repo.createPolicy(
        {
          ...scope(ctx),
          ...stamp(ctx),
          patientId: patient.id,
          insurerId: input.insurerId,
          tpaId: input.tpaId,
          policyNumberEncrypted: encryptField(input.policyNumber),
          policyNumberLast4: input.policyNumber.slice(-4),
          policyNumberHash: hash,
          memberId: input.memberId,
          sumInsuredMinor: input.sumInsuredMinor,
          validFrom: dayDate(input.validFrom),
          validTo: dayDate(input.validTo),
          relationship: input.relationship,
          primaryHolderName: input.relationship === 'SELF' ? null : input.primaryHolderName,
        },
        tx,
      );
      await auditService.record(
        ctx,
        { action: 'create', entity: 'insurance_policy', entityId: created.id, patientId: patient.id, summary: `Added policy ending ${created.policyNumberLast4} for ${patient.fullName} (${patient.mrn})` },
        tx,
      );
      return created;
    });
    return toPolicy(row, await payersFor(ctx, [row]), day);
  },

  async updatePolicy(ctx: AuthedContext, id: string, input: UpdatePolicyInput) {
    const day = await today(ctx);
    const row = await prisma.$transaction(async (tx) => {
      const before = await policyOrThrow(ctx, id, tx);
      assertVersion('policy', before, input.version);
      await assertPolicyPayers(ctx, input.insurerId, input.tpaId, tx);
      const number = input.policyNumber
        ? { policyNumberEncrypted: encryptField(input.policyNumber), policyNumberLast4: input.policyNumber.slice(-4), policyNumberHash: policyHash(input.insurerId, input.policyNumber) }
        : {};
      const after = await repo.updatePolicy(
        id,
        {
          insurerId: input.insurerId,
          tpaId: input.tpaId,
          ...number,
          memberId: input.memberId,
          sumInsuredMinor: input.sumInsuredMinor,
          validFrom: dayDate(input.validFrom),
          validTo: dayDate(input.validTo),
          relationship: input.relationship,
          primaryHolderName: input.relationship === 'SELF' ? null : input.primaryHolderName,
          isActive: input.isActive,
          updatedBy: ctx.user.id,
        },
        input.version,
        tx,
      );
      // The policy number is compared but never written to the audit log.
      const changes = diffChanges(before, after, ['insurerId', 'tpaId', 'memberId', 'sumInsuredMinor', 'validFrom', 'validTo', 'relationship', 'isActive'] as const);
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'insurance_policy',
          entityId: id,
          patientId: before.patientId,
          summary: `Updated policy ending ${after.policyNumberLast4}${before.policyNumberHash !== after.policyNumberHash ? ' (policy number changed)' : ''}`,
          changes,
        },
        tx,
      );
      return after;
    });
    return toPolicy(row, await payersFor(ctx, [row]), day);
  },

  // ---- Pre-authorisations ----------------------------------------------------------------------

  async listPreauths(ctx: AuthedContext, query: ListPreauthsQuery) {
    const matches = query.search ? await patientsService.search(ctx, { search: query.search, page: 1, pageSize: 50, sort: undefined }) : null;
    const { rows, total } = await repo.listPreauths(ctx.user.branchId, query, matches ? matches.data.map((p) => p.id) : null);
    if (query.patientId) {
      await auditService.record(ctx, { action: 'read', entity: 'insurance_preauth', entityId: query.patientId, patientId: query.patientId, summary: 'Viewed pre-authorisations of a patient' });
    }
    return toPage(await presentPreauths(ctx, rows), total, query);
  },

  async getPreauth(ctx: AuthedContext, id: string) {
    const row = await preauthOrThrow(ctx, id);
    await auditService.record(ctx, { action: 'read', entity: 'insurance_preauth', entityId: id, patientId: row.patientId, summary: `Viewed pre-authorisation ${row.preauthNumber}` });
    return presentPreauth(ctx, row);
  },

  async createPreauth(ctx: AuthedContext, input: CreatePreauthInput) {
    const policy = await policyOrThrow(ctx, input.policyId);
    if (!policy.isActive) throw businessRule('POLICY_INACTIVE', 'This policy is no longer active.');
    const day = await today(ctx);
    if (isoDay(policy.validTo)! < day) throw businessRule('POLICY_EXPIRED', `This policy ended on ${isoDay(policy.validTo)}.`);
    const patient = await patientsService.brief(ctx, policy.patientId);
    let admissionNumber: string | null = null;
    if (input.admissionId) {
      const admission = await ipdService.admissionBrief(ctx, input.admissionId);
      if (admission.patientId !== policy.patientId) throw businessRule('WRONG_PATIENT', 'This admission is of a different patient from the policy.');
      admissionNumber = admission.admissionNumber;
    }
    if (input.requestedMinor > policy.sumInsuredMinor) throw businessRule('ABOVE_SUM_INSURED', `The amount asked for is more than the sum insured (${rupees(policy.sumInsuredMinor)}).`);
    const row = await prisma.$transaction(async (tx) => {
      const preauthNumber = await settingsService.nextId(ctx, 'insurance_preauth', tx);
      const created = await repo.createPreauth(
        {
          ...scope(ctx),
          ...stamp(ctx),
          preauthNumber,
          patientId: policy.patientId,
          policyId: policy.id,
          admissionId: input.admissionId,
          admissionNumber,
          diagnosis: input.diagnosis,
          plannedProcedure: input.plannedProcedure,
          requestedMinor: input.requestedMinor,
        },
        tx,
      );
      await auditService.record(
        ctx,
        { action: 'create', entity: 'insurance_preauth', entityId: created.id, patientId: policy.patientId, summary: `Drafted pre-authorisation ${preauthNumber} for ${rupees(input.requestedMinor)} for ${patient.fullName} (${patient.mrn})` },
        tx,
      );
      return created;
    });
    return presentPreauth(ctx, row);
  },

  async transitionPreauth(ctx: AuthedContext, id: string, input: PreauthTransitionInput) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await preauthOrThrow(ctx, id, tx);
      assertVersion('pre-authorisation', before, input.version);
      if (!PREAUTH_MOVES[before.status].includes(input.status)) {
        throw businessRule('INVALID_TRANSITION', `A ${before.status.toLowerCase().replace('_', ' ')} pre-authorisation cannot be marked ${input.status.toLowerCase().replace('_', ' ')}.`);
      }
      const now = new Date();
      const data: Record<string, unknown> = { status: input.status, updatedBy: ctx.user.id };
      if (input.payerReference) data['payerReference'] = input.payerReference;
      if (input.status === 'SUBMITTED') {
        if (before.status === 'DRAFT') data['submittedAt'] = now;
        data['queryNote'] = before.status === 'QUERY' ? before.queryNote : null;
      } else if (input.status === 'QUERY') {
        if (!input.note) throw businessRule('NOTE_REQUIRED', 'Write what the payer asked.');
        data['queryNote'] = input.note;
      } else {
        // A decision.
        let approved: number | null = null;
        if (input.status === 'APPROVED') approved = input.approvedMinor ?? before.requestedMinor;
        if (input.status === 'PARTIALLY_APPROVED') {
          if (input.approvedMinor === null || input.approvedMinor <= 0) throw businessRule('AMOUNT_REQUIRED', 'Enter the amount the payer approved.');
          if (input.approvedMinor >= before.requestedMinor) throw businessRule('NOT_PARTIAL', 'The approved amount is the full amount asked for. Mark it approved.');
          approved = input.approvedMinor;
        }
        if (approved !== null && approved > before.requestedMinor) throw businessRule('ABOVE_REQUESTED', 'The approved amount is more than the amount asked for.');
        if (input.status === 'REJECTED' && !input.note) throw businessRule('NOTE_REQUIRED', 'Give the payer’s reason for rejecting it.');
        data['approvedMinor'] = approved;
        data['decisionNote'] = input.note;
        data['decidedAt'] = now;
      }
      const after = await repo.updatePreauth(id, data, input.version, tx);
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'insurance_preauth',
          entityId: id,
          patientId: before.patientId,
          summary: `Pre-authorisation ${before.preauthNumber} marked ${input.status.toLowerCase().replace('_', ' ')}${after.approvedMinor !== null && after.approvedMinor !== before.approvedMinor ? ` for ${rupees(after.approvedMinor)}` : ''}`,
          changes: { status: { from: before.status, to: input.status } },
        },
        tx,
      );
      return after;
    });
    return presentPreauth(ctx, row);
  },

  // More money asked for on an approved pre-auth (a longer stay, a costlier procedure).
  async requestEnhancement(ctx: AuthedContext, id: string, input: EnhancementInput) {
    const row = await prisma.$transaction(async (tx) => {
      const preauth = await preauthOrThrow(ctx, id, tx);
      if (preauth.status !== 'APPROVED' && preauth.status !== 'PARTIALLY_APPROVED') throw businessRule('NOT_APPROVED', 'Ask for an enhancement only on an approved pre-authorisation.');
      if (preauth.enhancements.some((e) => e.status === 'PENDING')) throw businessRule('ENHANCEMENT_PENDING', 'An enhancement is already waiting for the payer.');
      await repo.createEnhancement({ ...scope(ctx), ...stamp(ctx), preauthId: id, requestedMinor: input.requestedMinor, reason: input.reason }, tx);
      const after = await repo.updatePreauth(id, { updatedBy: ctx.user.id }, undefined, tx);
      await auditService.record(
        ctx,
        { action: 'create', entity: 'insurance_enhancement', entityId: id, patientId: preauth.patientId, summary: `Asked for an enhancement of ${rupees(input.requestedMinor)} on ${preauth.preauthNumber}: ${input.reason}` },
        tx,
      );
      return after;
    });
    return presentPreauth(ctx, row);
  },

  async decideEnhancement(ctx: AuthedContext, id: string, enhancementId: string, input: EnhancementDecisionInput) {
    const row = await prisma.$transaction(async (tx) => {
      const preauth = await preauthOrThrow(ctx, id, tx);
      const enhancement = preauth.enhancements.find((e) => e.id === enhancementId);
      if (!enhancement) throw notFound('Enhancement');
      if (enhancement.status !== 'PENDING') throw businessRule('ENHANCEMENT_DECIDED', 'This enhancement is already decided.');
      const approved = input.approved ? (input.approvedMinor ?? enhancement.requestedMinor) : null;
      if (approved !== null && (approved <= 0 || approved > enhancement.requestedMinor)) throw businessRule('INVALID_AMOUNT', 'The approved amount must be above zero and no more than asked for.');
      await repo.updateEnhancement(enhancementId, { status: input.approved ? 'APPROVED' : 'REJECTED', approvedMinor: approved, decidedAt: new Date(), decisionNote: input.note, updatedBy: ctx.user.id }, tx);
      const after = await repo.updatePreauth(id, { approvedMinor: (preauth.approvedMinor ?? 0) + (approved ?? 0), updatedBy: ctx.user.id }, undefined, tx);
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'insurance_enhancement',
          entityId: id,
          patientId: preauth.patientId,
          summary: input.approved ? `Enhancement of ${rupees(approved!)} approved on ${preauth.preauthNumber}` : `Enhancement on ${preauth.preauthNumber} rejected`,
          changes: { approvedMinor: { from: preauth.approvedMinor, to: after.approvedMinor } },
        },
        tx,
      );
      return after;
    });
    return presentPreauth(ctx, row);
  },

  // ---- Claims ----------------------------------------------------------------------------------

  async listClaims(ctx: AuthedContext, query: ListClaimsQuery) {
    const matches = query.search ? await patientsService.search(ctx, { search: query.search, page: 1, pageSize: 50, sort: undefined }) : null;
    const { rows, total } = await repo.listClaims(ctx.user.branchId, query, matches ? matches.data.map((p) => p.id) : null);
    if (query.patientId) {
      await auditService.record(ctx, { action: 'read', entity: 'insurance_claim', entityId: query.patientId, patientId: query.patientId, summary: 'Viewed insurance claims of a patient' });
    }
    return toPage(await presentClaims(ctx, rows), total, query);
  },

  async getClaim(ctx: AuthedContext, id: string) {
    const row = await claimOrThrow(ctx, id);
    await auditService.record(ctx, { action: 'read', entity: 'insurance_claim', entityId: id, patientId: row.patientId, summary: `Viewed claim ${row.claimNumber}` });
    return presentClaim(ctx, row);
  },

  // A claim for a final bill, under the patient's policy (and its approved pre-auth, if any).
  async createClaim(ctx: AuthedContext, input: CreateClaimInput) {
    const policy = await policyOrThrow(ctx, input.policyId);
    // billingService.getBill also audits the read of the bill.
    const bill = await billingService.getBill(ctx, input.billId);
    if (bill.status !== 'FINAL' || !bill.billNumber) throw businessRule('BILL_NOT_FINAL', 'Only a final bill can be claimed.');
    if (bill.patient.id !== policy.patientId) throw businessRule('WRONG_PATIENT', 'The bill is of a different patient from the policy.');
    if (input.claimedMinor > bill.totalMinor) throw businessRule('ABOVE_BILL', `The claim is more than the bill total (${rupees(bill.totalMinor)}).`);
    if (input.claimedMinor > policy.sumInsuredMinor) throw businessRule('ABOVE_SUM_INSURED', `The claim is more than the sum insured (${rupees(policy.sumInsuredMinor)}).`);
    const row = await prisma.$transaction(async (tx) => {
      if (input.preauthId) {
        const preauth = await preauthOrThrow(ctx, input.preauthId, tx);
        if (preauth.policyId !== policy.id) throw businessRule('WRONG_PREAUTH', 'This pre-authorisation is under a different policy.');
        if (preauth.status !== 'APPROVED' && preauth.status !== 'PARTIALLY_APPROVED') throw businessRule('PREAUTH_NOT_APPROVED', `Pre-authorisation ${preauth.preauthNumber} is not approved.`);
      }
      const existing = await repo.findLiveClaimForBill(bill.id, tx);
      if (existing) throw clash('BILL_ALREADY_CLAIMED', `Bill ${bill.billNumber} is already claimed on ${existing.claimNumber}.`);
      const claimNumber = await settingsService.nextId(ctx, 'insurance_claim', tx);
      const created = await repo.createClaim(
        {
          ...scope(ctx),
          ...stamp(ctx),
          claimNumber,
          patientId: policy.patientId,
          policyId: policy.id,
          preauthId: input.preauthId,
          billId: bill.id,
          billNumber: bill.billNumber!,
          billTotalMinor: bill.totalMinor,
          claimedMinor: input.claimedMinor,
          submittedAt: new Date(),
        },
        tx,
      );
      await auditService.record(
        ctx,
        { action: 'create', entity: 'insurance_claim', entityId: created.id, patientId: policy.patientId, summary: `Submitted claim ${claimNumber} for ${rupees(input.claimedMinor)} on bill ${bill.billNumber}` },
        tx,
      );
      return created;
    });
    return presentClaim(ctx, row);
  },

  async transitionClaim(ctx: AuthedContext, id: string, input: ClaimTransitionInput) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await claimOrThrow(ctx, id, tx);
      assertVersion('claim', before, input.version);
      if (!CLAIM_MOVES[before.status].includes(input.status)) throw businessRule('INVALID_TRANSITION', `A ${before.status.toLowerCase()} claim cannot be marked ${input.status.toLowerCase()}.`);
      const data =
        input.status === 'QUERY'
          ? { status: input.status, queryNote: input.note }
          : input.status === 'REJECTED'
            ? { status: input.status, rejectionReason: input.note, closedAt: new Date() }
            : { status: input.status };
      const after = await repo.updateClaim(id, { ...data, updatedBy: ctx.user.id }, input.version, tx);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'insurance_claim', entityId: id, patientId: before.patientId, summary: `Claim ${before.claimNumber} marked ${input.status.toLowerCase()}`, changes: { status: { from: before.status, to: input.status } } },
        tx,
      );
      return after;
    });
    return presentClaim(ctx, row);
  },

  // The payer's settlement. Publishes InsuranceClaimSettled so billing can record the payer's
  // payment against the bill.
  async settleClaim(ctx: AuthedContext, id: string, input: SettleClaimInput) {
    const day = await today(ctx);
    if (input.settledOn > day) throw businessRule('INVALID_DATE', 'The settlement date is in the future.');
    const row = await prisma.$transaction(async (tx) => {
      const before = await claimOrThrow(ctx, id, tx);
      assertVersion('claim', before, input.version);
      if (!OPEN_CLAIM.includes(before.status)) throw businessRule('CLAIM_CLOSED', `This claim is already ${before.status.toLowerCase().replace('_', ' ')}.`);
      const status = settlementStatus(before.claimedMinor, input);
      const after = await repo.updateClaim(
        id,
        {
          status,
          settledMinor: input.settledMinor,
          tdsMinor: input.tdsMinor,
          disallowedMinor: input.disallowedMinor,
          disallowanceReason: input.disallowedMinor > 0 ? input.disallowanceReason : null,
          settledOn: dayDate(input.settledOn),
          settlementReference: input.settlementReference,
          closedAt: new Date(),
          updatedBy: ctx.user.id,
        },
        input.version,
        tx,
      );
      const payers = await payersFor(ctx, [before.policy]);
      const insurer = payers.get(before.policy.insurerId);
      const tpa = before.policy.tpaId ? payers.get(before.policy.tpaId) : undefined;
      await publish(
        ctx,
        {
          name: 'InsuranceClaimSettled',
          claimId: id,
          claimNumber: before.claimNumber,
          billId: before.billId,
          patientId: before.patientId,
          payerName: tpa?.name ?? insurer?.name ?? 'Insurer',
          claimedMinor: before.claimedMinor,
          settledMinor: input.settledMinor,
          tdsMinor: input.tdsMinor,
          disallowedMinor: input.disallowedMinor,
          settledOn: input.settledOn,
          settlementReference: input.settlementReference,
          branchId: ctx.user.branchId,
          hospitalId: ctx.user.hospitalId,
        },
        tx,
      );
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'insurance_claim',
          entityId: id,
          patientId: before.patientId,
          summary: `Claim ${before.claimNumber} ${status === 'SETTLED' ? 'settled' : 'partly settled'}: ${rupees(input.settledMinor)} paid, TDS ${rupees(input.tdsMinor)}, disallowed ${rupees(input.disallowedMinor)}`,
          changes: { status: { from: before.status, to: status } },
        },
        tx,
      );
      return after;
    });
    return presentClaim(ctx, row);
  },

  // ---- Documents (pre-auth and claim papers) ---------------------------------------------------

  async uploadDocument(ctx: AuthedContext, target: { preauthId?: string; claimId?: string }, input: UploadDocumentInput, file: UploadedFile | undefined) {
    if (!file || file.size === 0) throw businessRule('FILE_REQUIRED', 'Choose a file to upload.');
    const type = detectFileType(file.buffer);
    if (!type) throw businessRule('UNSUPPORTED_FILE_TYPE', 'Upload a PDF, JPEG or PNG file.');
    const owner = target.preauthId ? await preauthOrThrow(ctx, target.preauthId) : await claimOrThrow(ctx, target.claimId!);
    const label = 'preauthNumber' in owner ? owner.preauthNumber : owner.claimNumber;
    // The file is written first; an unreferenced file left by a failed save is harmless.
    const storageKey = `insurance/${owner.patientId}/${randomUUID()}.${type.extension}`;
    await fileStorage.put(storageKey, file.buffer, type.mimeType);
    await prisma.$transaction(async (tx) => {
      const doc = await repo.createDocument(
        {
          ...scope(ctx),
          ...stamp(ctx),
          patientId: owner.patientId,
          preauthId: target.preauthId ?? null,
          claimId: target.claimId ?? null,
          title: input.title,
          fileName: safeFileName(file.originalname, type.extension),
          mimeType: type.mimeType,
          sizeBytes: file.size,
          storageKey,
        },
        tx,
      );
      await auditService.record(ctx, { action: 'create', entity: 'insurance_document', entityId: doc.id, patientId: owner.patientId, summary: `Uploaded "${input.title}" to ${label}` }, tx);
    });
    return target.preauthId ? presentPreauth(ctx, (await preauthOrThrow(ctx, target.preauthId))) : presentClaim(ctx, await claimOrThrow(ctx, target.claimId!));
  },

  async openDocument(ctx: AuthedContext, documentId: string) {
    const doc = await repo.findDocument(ctx.user.branchId, documentId);
    if (!doc) throw notFound('Document');
    const stream = await fileStorage.read(doc.storageKey);
    if (!stream) throw businessRule('FILE_MISSING', 'The file for this document cannot be found. Ask IT to restore it from backup.');
    await auditService.record(ctx, { action: 'read', entity: 'insurance_document', entityId: doc.id, patientId: doc.patientId, summary: `Opened insurance document "${doc.title}"` });
    return { stream, mimeType: doc.mimeType, fileName: doc.fileName, sizeBytes: doc.sizeBytes };
  },
};
