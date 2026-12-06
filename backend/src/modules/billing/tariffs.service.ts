import { auditService } from '../../audit/index.ts';
import { businessRule, conflict, notFound } from '../../common/errors.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { BillingCorporate, BillingTariff } from '../../database/generated/client.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { billingRepository } from './billing.repository.ts';
import type {
  CorporateInput,
  CreditNoteInput,
  ListCorporatesQuery,
  ListCreditNotesQuery,
  ListTariffsQuery,
  TariffInput,
  TariffRatesInput,
  UpdateCorporateInput,
  UpdateTariffInput,
} from './billing.schemas.ts';
import { tariffsRepository as repo } from './tariffs.repository.ts';

const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });
const rupees = (minor: number) => `₹${(minor / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

type TariffRow = BillingTariff & { _count: { rates: number } };

function toTariff(t: TariffRow, corporates: Map<string, string>) {
  return {
    id: t.id,
    code: t.code,
    name: t.name,
    payerKind: t.payerKind,
    categories: t.categories,
    corporate: t.corporateId ? { id: t.corporateId, name: corporates.get(t.corporateId) ?? null } : null,
    payerShareBasisPoints: t.payerShareBasisPoints,
    isActive: t.isActive,
    note: t.note,
    rateCount: t._count.rates,
    version: t.version,
  };
}

function toCorporate(c: BillingCorporate) {
  return {
    id: c.id,
    code: c.code,
    name: c.name,
    contactName: c.contactName,
    phone: c.phone,
    email: c.email,
    gstin: c.gstin,
    address: c.address,
    creditDays: c.creditDays,
    creditLimitMinor: c.creditLimitMinor,
    isActive: c.isActive,
    version: c.version,
  };
}

export interface ResolvedTariff {
  id: string;
  name: string;
  payerKind: 'SELF' | 'CORPORATE' | 'INSURANCE' | 'SCHEME';
  payerName: string | null;
  corporateId: string | null;
  payerShareBasisPoints: number;
  rates: Map<string, number>;
  // Chosen by staff instead of the one the patient's category gives.
  overridden: boolean;
}

type PatientForTariff = { category: string; corporateName: string | null; insurerName: string | null; fullName?: string } | null;

async function categoryDefault(ctx: AuthedContext, patient: NonNullable<PatientForTariff>, db: Db) {
  const corporate = patient.category === 'CORPORATE' && patient.corporateName ? await repo.findCorporateByName(ctx.user.branchId, patient.corporateName, db) : null;
  return repo.tariffForCategory(ctx.user.branchId, patient.category, corporate?.id ?? null, db);
}

async function withRates(ctx: AuthedContext, t: BillingTariff, patient: PatientForTariff, overridden: boolean, db: Db): Promise<ResolvedTariff> {
  const rates = new Map((await repo.rates(t.id, db)).map((r) => [r.serviceId, r.priceMinor]));
  const corporate = t.corporateId ? await repo.findCorporate(ctx.user.branchId, t.corporateId, db) : null;
  const payerName =
    t.payerKind === 'SELF' ? null : t.payerKind === 'CORPORATE' ? (corporate?.name ?? t.name) : t.payerKind === 'INSURANCE' ? (patient?.insurerName ?? t.name) : t.name;
  return { id: t.id, name: t.name, payerKind: t.payerKind, payerName, corporateId: t.corporateId, payerShareBasisPoints: t.payerShareBasisPoints, rates, overridden };
}

// The tariff a bill is priced from. With no choice, the one the patient's category gives (none:
// the service master price). Choosing another needs a reason, recorded on the bill. `keep` re-reads
// the tariff a draft was already made with, even if it has since been switched off.
export async function resolveTariff(
  ctx: AuthedContext,
  patient: PatientForTariff,
  tariffId: string | null,
  overrideReason: string | null,
  db: Db,
  { keep = false } = {},
): Promise<ResolvedTariff | null> {
  if (keep && tariffId) {
    const t = await repo.findTariff(ctx.user.branchId, tariffId, db);
    return t ? withRates(ctx, t, patient, false, db) : null;
  }
  const byCategory = patient ? await categoryDefault(ctx, patient, db) : null;
  if (!tariffId) return byCategory ? withRates(ctx, byCategory, patient, false, db) : null;
  const chosen = await repo.findTariff(ctx.user.branchId, tariffId, db);
  if (!chosen || !chosen.isActive) throw businessRule('INVALID_TARIFF', 'Choose an active tariff.');
  const overridden = chosen.id !== byCategory?.id;
  if (overridden && !overrideReason) {
    throw businessRule('TARIFF_REASON_REQUIRED', 'Say why this patient is billed on a different tariff from their category.', [
      { path: 'tariffOverrideReason', message: 'Give the reason for the tariff' },
    ]);
  }
  return withRates(ctx, chosen, patient, overridden, db);
}

async function tariffOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const t = await repo.findTariff(ctx.user.branchId, id, db);
  if (!t) throw notFound('Tariff');
  return t;
}

async function corporateOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const c = await repo.findCorporate(ctx.user.branchId, id, db);
  if (!c) throw notFound('Corporate client');
  return c;
}

async function presentTariff(ctx: AuthedContext, t: TariffRow) {
  return toTariff(t, await repo.corporateNames(t.corporateId ? [t.corporateId] : []));
}

export const tariffsService = {
  // ---- Tariffs ----

  async listTariffs(ctx: AuthedContext, query: ListTariffsQuery) {
    const { rows, total } = await repo.listTariffs(ctx.user.branchId, query);
    const corporates = await repo.corporateNames(rows.flatMap((r) => (r.corporateId ? [r.corporateId] : [])));
    return toPage(rows.map((r) => toTariff(r, corporates)), total, query);
  },

  // A tariff with every service of the master and its price on this tariff (null: master price).
  async getTariff(ctx: AuthedContext, id: string) {
    const t = await tariffOrThrow(ctx, id);
    const rates = await repo.rates(id);
    return { ...(await presentTariff(ctx, t)), rates: rates.map((r) => ({ serviceId: r.serviceId, priceMinor: r.priceMinor })) };
  },

  async createTariff(ctx: AuthedContext, input: TariffInput) {
    return prisma.$transaction(async (tx) => {
      if (await repo.findTariffByCode(ctx.user.branchId, input.code, tx)) throw conflict(`A tariff with code ${input.code} already exists.`);
      if (input.corporateId) await corporateOrThrow(ctx, input.corporateId, tx);
      const t = await repo.createTariff({ ...scope(ctx), ...stamp(ctx), ...input }, tx);
      await auditService.record(ctx, { action: 'create', entity: 'tariff', entityId: t.id, summary: `Created tariff ${t.name} (${t.code})` }, tx);
      return presentTariff(ctx, t);
    });
  },

  async updateTariff(ctx: AuthedContext, id: string, input: UpdateTariffInput) {
    return prisma.$transaction(async (tx) => {
      const before = await tariffOrThrow(ctx, id, tx);
      const { version, ...fields } = input;
      assertVersion('tariff', before, version);
      if (fields.payerShareBasisPoints && before.payerKind === 'SELF') throw businessRule('SELF_PAY_SHARE', 'A self-pay tariff has no payer share.');
      const after = await repo.updateTariff(id, { ...fields, updatedBy: ctx.user.id }, version, tx);
      await auditService.record(ctx, { action: 'update', entity: 'tariff', entityId: id, summary: `Changed tariff ${after.name}` }, tx);
      return presentTariff(ctx, after);
    });
  },

  // Replaces the rate list. New bills only: bills keep the prices they were made with.
  async setRates(ctx: AuthedContext, id: string, input: TariffRatesInput) {
    return prisma.$transaction(async (tx) => {
      const before = await tariffOrThrow(ctx, id, tx);
      assertVersion('tariff', before, input.version);
      const ids = [...new Set(input.rates.map((r) => r.serviceId))];
      if (ids.length !== input.rates.length) throw businessRule('DUPLICATE_SERVICE', 'A service is listed twice.');
      const services = await settingsService.pricedServices(ctx, ids, tx);
      if (services.size !== ids.length) throw businessRule('INVALID_SERVICE', 'One of the services is not in the service master.');
      await repo.replaceRates(id, input.rates.map((r) => ({ ...scope(ctx), ...stamp(ctx), tariffId: id, serviceId: r.serviceId, priceMinor: r.priceMinor })), tx);
      const after = await repo.updateTariff(id, { updatedBy: ctx.user.id }, input.version, tx);
      await auditService.record(ctx, { action: 'update', entity: 'tariff', entityId: id, summary: `Set ${input.rates.length} rates on tariff ${before.name}` }, tx);
      return { ...(await presentTariff(ctx, after)), rates: input.rates };
    });
  },

  // What the bill screen shows before saving: the tariff this patient would be billed on.
  async tariffForPatient(ctx: AuthedContext, patientId: string) {
    const patient = await patientsService.brief(ctx, patientId);
    const t = await categoryDefault(ctx, patient, prisma);
    const resolved = t ? await withRates(ctx, t, patient, false, prisma) : null;
    return {
      category: patient.category,
      tariff: resolved
        ? { id: resolved.id, name: resolved.name, payerKind: resolved.payerKind, payerName: resolved.payerName, payerShareBasisPoints: resolved.payerShareBasisPoints, rates: [...resolved.rates].map(([serviceId, priceMinor]) => ({ serviceId, priceMinor })) }
        : null,
    };
  },

  // ---- Corporate clients ----

  async listCorporates(ctx: AuthedContext, query: ListCorporatesQuery) {
    const { rows, total } = await repo.listCorporates(ctx.user.branchId, query);
    return toPage(rows.map(toCorporate), total, query);
  },

  async getCorporate(ctx: AuthedContext, id: string) {
    const c = await corporateOrThrow(ctx, id);
    return { ...toCorporate(c), outstandingMinor: await repo.corporateOutstanding(id) };
  },

  async createCorporate(ctx: AuthedContext, input: CorporateInput) {
    return prisma.$transaction(async (tx) => {
      if (await repo.findCorporateByCode(ctx.user.branchId, input.code, tx)) throw conflict(`A corporate client with code ${input.code} already exists.`);
      const c = await repo.createCorporate({ ...scope(ctx), ...stamp(ctx), ...input, gstin: input.gstin ?? null }, tx);
      await auditService.record(ctx, { action: 'create', entity: 'corporate', entityId: c.id, summary: `Added corporate client ${c.name}` }, tx);
      return toCorporate(c);
    });
  },

  async updateCorporate(ctx: AuthedContext, id: string, input: UpdateCorporateInput) {
    return prisma.$transaction(async (tx) => {
      const before = await corporateOrThrow(ctx, id, tx);
      const { version, ...fields } = input;
      assertVersion('corporate client', before, version);
      const after = await repo.updateCorporate(id, { ...fields, updatedBy: ctx.user.id }, version, tx);
      await auditService.record(ctx, { action: 'update', entity: 'corporate', entityId: id, summary: `Changed corporate client ${after.name}` }, tx);
      return toCorporate(after);
    });
  },

  // ---- Credit notes ----

  // Takes money off a final bill without cancelling it. Cannot take off more than the patient
  // still owes; if they have paid, refund instead (or as well).
  async issueCreditNote(ctx: AuthedContext, billId: string, input: CreditNoteInput) {
    return prisma.$transaction(async (tx) => {
      const bill = await billingRepository.findBill(ctx.user.branchId, billId, tx);
      if (!bill) throw notFound('Bill');
      assertVersion('bill', bill, input.version);
      if (bill.status !== 'FINAL') throw businessRule('BILL_NOT_FINAL', 'A credit note is for a final bill. Change a draft directly.');
      if (!(await repo.addCredit(bill.id, input.amountMinor, tx))) {
        const left = bill.totalMinor - bill.payerShareMinor - bill.creditedMinor - bill.paidMinor;
        throw businessRule('CREDIT_OVER_DUE', `Only ${rupees(Math.max(0, left))} is still due from the patient. Refund money already paid instead.`);
      }
      const creditNoteNumber = await settingsService.nextId(ctx, 'credit_note', tx);
      const note = await repo.createCreditNote(
        { ...scope(ctx), ...stamp(ctx), creditNoteNumber, billId: bill.id, patientId: bill.patientId, amountMinor: input.amountMinor, reason: input.reason },
        tx,
      );
      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'credit_note',
          entityId: note.id,
          patientId: bill.patientId,
          summary: `Issued credit note ${creditNoteNumber} of ${rupees(input.amountMinor)} on ${bill.billNumber}: ${input.reason}`,
        },
        tx,
      );
      return { id: note.id, creditNoteNumber, bill: { id: bill.id, billNumber: bill.billNumber }, patientId: bill.patientId, amountMinor: note.amountMinor, reason: note.reason, issuedAt: note.issuedAt };
    });
  },

  async listCreditNotes(ctx: AuthedContext, query: ListCreditNotesQuery) {
    const { rows, total } = await repo.listCreditNotes(ctx.user.branchId, query);
    if (query.patientId) {
      await auditService.record(ctx, { action: 'read', entity: 'billing', entityId: query.patientId, patientId: query.patientId, summary: 'Viewed credit notes of a patient' });
    }
    return toPage(
      rows.map((n) => ({ id: n.id, creditNoteNumber: n.creditNoteNumber, bill: n.bill, patientId: n.patientId, amountMinor: n.amountMinor, reason: n.reason, issuedAt: n.issuedAt })),
      total,
      query,
    );
  },
};
