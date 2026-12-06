import { auditService } from '../../audit/index.ts';
import { AppError, businessRule, forbidden, notFound } from '../../common/errors.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { publish } from '../../common/events.ts';
import { dayRangeIn } from '../../common/time-zone.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { BillingBill, BillingBillItem, BillingPayment } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { billingRepository as repo, type DateRange } from './billing.repository.ts';
import { resolveTariff, type ResolvedTariff } from './tariffs.service.ts';
import { applyPackageCoverage, packageIncludesOf, remainingIncludes } from './package-coverage.ts';
import type { Prisma } from '../../database/client.ts';
import { packagesRepository } from './packages.repository.ts';
import type {
  BillItemInput,
  CancelBillInput,
  CreateBillInput,
  CreatePaymentInput,
  ListBillsQuery,
  ListPaymentsQuery,
  PatientServicesQuery,
  UpdateBillInput,
} from './billing.schemas.ts';

const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
// Every row carries its tenant (hospital) and site (branch): see decision 0014.
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });

const rupees = (minor: number) => `₹${(minor / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// ---- Money ---------------------------------------------------------------------------------------

export interface PricedService {
  id: string | null;
  code: string;
  name: string;
  category: string;
  hsnSac?: string | null;
  priceMinor: number;
  tax: { name: string; rateBasisPoints: number } | null;
}

// One bill line: price x quantity, less its discount, plus tax on what is left. Tax is rounded
// to the nearest paisa per line, as it is printed per line.
export function priceLine(service: PricedService, quantity: number, discountMinor: number) {
  const grossMinor = service.priceMinor * quantity;
  if (discountMinor > grossMinor) {
    throw businessRule('DISCOUNT_TOO_LARGE', `The discount on ${service.name} is more than its price (${rupees(grossMinor)}).`);
  }
  const rate = service.tax?.rateBasisPoints ?? 0;
  const taxMinor = Math.round(((grossMinor - discountMinor) * rate) / 10_000);
  return {
    serviceId: service.id,
    code: service.code,
    name: service.name,
    category: service.category,
    hsnSac: service.hsnSac ?? null,
    quantity,
    unitPriceMinor: service.priceMinor,
    discountMinor,
    taxName: service.tax?.name ?? null,
    taxRateBasisPoints: rate,
    taxMinor,
    totalMinor: grossMinor - discountMinor + taxMinor,
  };
}

export type PricedLine = ReturnType<typeof priceLine>;

export function billTotals(lines: Pick<PricedLine, 'quantity' | 'unitPriceMinor' | 'discountMinor' | 'taxMinor'>[]) {
  const subtotalMinor = lines.reduce((sum, l) => sum + l.quantity * l.unitPriceMinor, 0);
  const discountMinor = lines.reduce((sum, l) => sum + l.discountMinor, 0);
  const taxMinor = lines.reduce((sum, l) => sum + l.taxMinor, 0);
  return { subtotalMinor, discountMinor, taxMinor, totalMinor: subtotalMinor - discountMinor + taxMinor };
}

// Prices every line from the service master as it is now. Only active services can be billed.
// With a tariff, a service it lists is billed at the tariff's price; the rest at the master price.
async function priceItems(ctx: AuthedContext, items: BillItemInput[], db: Db, existing: BillingBillItem[] = [], rates: Map<string, number> = new Map()) {
  const services = await settingsService.pricedServices(ctx, items.flatMap((i) => (i.serviceId ? [i.serviceId] : [])), db);
  const kept = (lineId: string) => {
    const line = existing.find((l) => l.id === lineId && l.serviceId === null);
    return line && { id: null, code: line.code, name: line.name, category: line.category, hsnSac: line.hsnSac, isActive: true, priceMinor: line.unitPriceMinor, tax: line.taxName ? { name: line.taxName, rateBasisPoints: line.taxRateBasisPoints } : null };
  };
  return items.map((item) => {
    const service = item.lineId ? kept(item.lineId) : services.get(item.serviceId!);
    if (!service || !service.isActive) throw businessRule('INVALID_SERVICE', 'One of the services is not in the service master or is no longer in use. Remove it and add it again.');
    const rate = item.serviceId ? rates.get(item.serviceId) : undefined;
    return priceLine(rate === undefined ? service : { ...service, priceMinor: rate }, item.quantity, item.discountMinor);
  });
}

// The bill's payer columns: who else pays, and how much of this total.
function payerColumns(tariff: ResolvedTariff | null, totalMinor: number) {
  if (!tariff) return { tariffId: null, tariffName: null, payerKind: 'SELF' as const, payerName: null, corporateId: null, payerShareMinor: 0 };
  return {
    tariffId: tariff.id,
    tariffName: tariff.name,
    payerKind: tariff.payerKind,
    payerName: tariff.payerName,
    corporateId: tariff.corporateId,
    payerShareMinor: Math.round((totalMinor * tariff.payerShareBasisPoints) / 10_000),
  };
}

function assertDiscountReason(lines: PricedLine[], reason: string | null | undefined) {
  if (lines.some((l) => l.discountMinor > 0) && !reason) {
    throw businessRule('DISCOUNT_REASON_REQUIRED', 'Give the reason for the discount.', [{ path: 'discountReason', message: 'Give the reason for the discount' }]);
  }
}

// ---- Mapping rows to API shapes ------------------------------------------------------------------

type Names = Map<string, string>;
type Patients = Map<string, { id: string; mrn: string; fullName: string }>;
const who = (id: string | null, names: Names) => (id ? { id, name: names.get(id) ?? null } : null);
const patientRef = (id: string, patients: Patients) => patients.get(id) ?? { id, mrn: '', fullName: 'Unknown patient' };

// Still owed on a final bill, by anyone: the total less credit notes and money received.
const dueOf = (bill: Pick<BillingBill, 'status' | 'totalMinor' | 'paidMinor'> & { creditedMinor?: number }) =>
  bill.status === 'FINAL' ? bill.totalMinor - (bill.creditedMinor ?? 0) - bill.paidMinor : 0;
// What the patient still owes: the payer's share is collected from the payer (company, insurer, scheme).
const patientDueOf = (bill: BillingBill) =>
  bill.status === 'FINAL' ? Math.max(0, bill.totalMinor - bill.payerShareMinor - bill.creditedMinor - bill.paidMinor) : 0;

function toSummary(bill: BillingBill & { _count: { items: number } }, patients: Patients) {
  return {
    id: bill.id,
    billNumber: bill.billNumber,
    status: bill.status,
    source: bill.source,
    patient: patientRef(bill.patientId, patients),
    subtotalMinor: bill.subtotalMinor,
    discountMinor: bill.discountMinor,
    taxMinor: bill.taxMinor,
    totalMinor: bill.totalMinor,
    paidMinor: bill.paidMinor,
    dueMinor: dueOf(bill),
    patientDueMinor: patientDueOf(bill),
    creditedMinor: bill.creditedMinor,
    payer: { kind: bill.payerKind, name: bill.payerName, corporateId: bill.corporateId, shareMinor: bill.payerShareMinor },
    tariff: bill.tariffId ? { id: bill.tariffId, name: bill.tariffName ?? '' } : null,
    itemCount: bill._count.items,
    createdAt: bill.createdAt,
    finalisedAt: bill.finalisedAt,
    version: bill.version,
  };
}

function toItem({ hospitalId: _h, branchId: _b, billId: _bill, position: _p, createdAt: _c, updatedAt: _u, createdBy: _cb, updatedBy: _ub, ...item }: BillingBillItem) {
  return item;
}

type PaymentRow = BillingPayment & { bill: { id: string; billNumber: string | null } | null };

function toPayment(p: PaymentRow, patients: Patients, names: Names) {
  return {
    id: p.id,
    receiptNumber: p.receiptNumber,
    kind: p.kind,
    mode: p.mode,
    amountMinor: p.amountMinor,
    reference: p.reference,
    note: p.note,
    patient: patientRef(p.patientId, patients),
    bill: p.bill,
    receivedAt: p.receivedAt,
    receivedBy: who(p.createdBy, names),
  };
}

async function billOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const bill = await repo.findBill(ctx.user.branchId, id, db);
  if (!bill) throw notFound('Bill');
  return bill;
}

async function hospitalDayRange(ctx: AuthedContext, from?: string, to?: string): Promise<DateRange> {
  if (!from && !to) return {};
  const { timezone } = await settingsService.getHospitalSummary(ctx.user.hospitalId);
  return { start: from ? dayRangeIn(timezone, from).start : undefined, end: to ? dayRangeIn(timezone, to).end : undefined };
}

async function draftFromServices(
  ctx: AuthedContext,
  input: { patientId: string; note: string; fee: { name: string; priceMinor: number } | null; serviceIds: string[]; source: 'OPD' | 'IPD' },
  tx: Db,
) {
  const patient = await patientsService.brief(ctx, input.patientId, tx);
  // OPD and IPD bills use the tariff of the patient's category.
  const tariff = await resolveTariff(ctx, patient, null, null, tx);
  const lines = [
    ...(input.fee ? [priceLine({ id: null, code: 'CONSULT', name: input.fee.name, category: 'CONSULTATION', priceMinor: input.fee.priceMinor, tax: null }, 1, 0)] : []),
    ...(await priceItems(ctx, input.serviceIds.map((serviceId) => ({ serviceId, quantity: 1, discountMinor: 0 })), tx, [], tariff?.rates)),
  ];
  const totals = billTotals(lines);
  const bill = await repo.createBill(
    { ...scope(ctx), ...stamp(ctx), source: input.source, patientId: patient.id, note: input.note, ...totals, ...payerColumns(tariff, totals.totalMinor), items: { create: lines.map((l, position) => ({ ...scope(ctx), ...stamp(ctx), ...l, position })) } },
    tx,
  );
  await auditService.record(ctx, { action: 'create', entity: 'bill', entityId: bill.id, patientId: patient.id, summary: `Made a draft bill of ${rupees(bill.totalMinor)} for ${patient.fullName} (${patient.mrn}) from ${input.note}` }, tx);
  return bill.id;
}

// An IPD running bill is finalised at discharge, with its room charges; cancelling it would leave
// the stay without a bill.
function assertNotRunningBill(bill: Pick<BillingBill, 'source'>) {
  if (bill.source === 'IPD') throw businessRule('IPD_BILL', 'This is the running bill of an inpatient stay. It is finalised at discharge, from the admission.');
}

async function readPatient(ctx: AuthedContext, patientId: string, summary: string) {
  await auditService.record(ctx, { action: 'read', entity: 'billing', entityId: patientId, patientId, summary });
}

// A bill's payer share after its total changes (running bills grow during the stay).
async function payerShareFor(ctx: AuthedContext, bill: Pick<BillingBill, 'tariffId' | 'payerShareMinor'>, totalMinor: number, tx: Db) {
  if (!bill.tariffId) return 0;
  const tariff = await resolveTariff(ctx, null, bill.tariffId, null, tx, { keep: true });
  return tariff ? payerColumns(tariff, totalMinor).payerShareMinor : bill.payerShareMinor;
}

// Zero-charges the lines a bill's package covers (see package-coverage.ts); the part over the
// included quantity is re-priced at the normal price.
function coverLines(bill: Pick<BillingBill, 'packageId' | 'packageIncludes' | 'packageValidUntil'>, lines: PricedLine[]) {
  if (!bill.packageId) return lines.map((l) => ({ ...l, includedInPackage: false }));
  return applyPackageCoverage(lines, bill, new Date(), (l, quantity) =>
    priceLine({ id: l.serviceId, code: l.code, name: l.name, category: l.category, hsnSac: l.hsnSac, priceMinor: l.unitPriceMinor, tax: l.taxName ? { name: l.taxName, rateBasisPoints: l.taxRateBasisPoints } : null }, quantity, 0),
  );
}

export type SavedLine = PricedLine & { includedInPackage?: boolean };

// A line already on a bill, as it is (price, tax and package flag kept).
export const keptLine = (i: BillingBillItem): SavedLine => ({
  serviceId: i.serviceId,
  code: i.code,
  name: i.name,
  category: i.category,
  hsnSac: i.hsnSac,
  quantity: i.quantity,
  unitPriceMinor: i.unitPriceMinor,
  discountMinor: i.discountMinor,
  taxName: i.taxName,
  taxRateBasisPoints: i.taxRateBasisPoints,
  taxMinor: i.taxMinor,
  totalMinor: i.totalMinor,
  includedInPackage: i.includedInPackage,
});

// For the package service, inside its transaction: replaces a draft's lines and totals (and the
// payer share), with the bill's version checked. `data` holds extra bill columns to set.
export async function saveDraftLines(ctx: AuthedContext, bill: BillingBill, lines: SavedLine[], data: Prisma.BillingBillUncheckedUpdateInput, version: number | undefined, tx: Db) {
  await repo.replaceItems(bill.id, lines.map((l, position) => ({ ...scope(ctx), ...stamp(ctx), ...l, includedInPackage: l.includedInPackage ?? false, billId: bill.id, position })), tx);
  const totals = billTotals(lines);
  return repo.updateBill(bill.id, { ...data, ...totals, payerShareMinor: await payerShareFor(ctx, bill, totals.totalMinor, tx), updatedBy: ctx.user.id }, tx, version);
}

export { coverLines, priceItems, billOrThrow };

export interface AddChargeInput {
  patientId: string;
  // The stay being charged: the line must go on the patient's running IPD bill (an error if
  // there is none). Without it, the running IPD bill if there is one, else the open OPD draft,
  // else a new OPD draft.
  admissionId?: string | null;
  // Named in the audit summary only.
  visitId?: string | null;
  serviceCode?: string;
  serviceId?: string;
  quantity: number;
  note: string;
  // The module adding it, e.g. DIET, AMBULANCE, BLOODBANK, INSURANCE.
  source: string;
}

// Finds a service of the master by id or exact code (active only).
async function chargeService(ctx: AuthedContext, input: Pick<AddChargeInput, 'serviceId' | 'serviceCode'>, db: Db) {
  let serviceId = input.serviceId;
  if (!serviceId && input.serviceCode) {
    const code = input.serviceCode.trim().toUpperCase();
    const page = await settingsService.listServices(ctx, { page: 1, pageSize: 20, search: code, isActive: true } as never);
    serviceId = (page.data as { id: string; code: string }[]).find((s) => s.code.toUpperCase() === code)?.id;
  }
  if (!serviceId) throw businessRule('INVALID_SERVICE', `There is no active service with code ${input.serviceCode ?? ''} in the service master.`);
  return serviceId;
}

// ---- Service -------------------------------------------------------------------------------------

export const billingService = {
  // ---- Bills ----

  async listBills(ctx: AuthedContext, query: ListBillsQuery) {
    const range = await hospitalDayRange(ctx, query.from, query.to);
    const { rows, total } = await repo.listBills(ctx.user.branchId, query, range);
    const patients = await patientsService.briefs(ctx, rows.map((r) => r.patientId));
    if (query.patientId) {
      const patient = patients.get(query.patientId);
      await readPatient(ctx, query.patientId, `Viewed bills of ${patient ? `${patient.fullName} (${patient.mrn})` : 'a patient'}`);
    }
    return toPage(rows.map((r) => toSummary(r, patients)), total, query);
  },

  async getBill(ctx: AuthedContext, id: string) {
    const bill = await billOrThrow(ctx, id);
    const detail = await this.billDetail(ctx, bill);
    await auditService.record(ctx, {
      action: 'read',
      entity: 'bill',
      entityId: id,
      patientId: bill.patientId,
      summary: `Viewed ${bill.billNumber ?? 'draft bill'} of ${detail.patient.fullName} (${detail.patient.mrn})`,
    });
    return detail;
  },

  async billDetail(ctx: AuthedContext, bill: NonNullable<Awaited<ReturnType<typeof repo.findBill>>>, db: Db = prisma) {
    const payments = await repo.paymentsForBill(bill.id, db);
    const [patients, names] = await Promise.all([
      patientsService.briefs(ctx, [bill.patientId]),
      usersService.names(ctx, [bill.createdBy, bill.finalisedBy, bill.cancelledBy, bill.discountApprovedBy, ...payments.map((p) => p.createdBy)]),
    ]);
    return {
      ...toSummary(bill, patients),
      note: bill.note,
      discountReason: bill.discountReason,
      tariffOverrideReason: bill.tariffOverrideReason,
      discountApprovedBy: who(bill.discountApprovedBy, names),
      createdBy: who(bill.createdBy, names),
      finalisedBy: who(bill.finalisedBy, names),
      cancelledAt: bill.cancelledAt,
      cancelledBy: who(bill.cancelledBy, names),
      cancelReason: bill.cancelReason,
      package: bill.packageId
        ? { id: bill.packageId, name: bill.packageName ?? '', validUntil: bill.packageValidUntil, includes: packageIncludesOf(bill.packageIncludes) }
        : null,
      items: bill.items.map(toItem),
      payments: payments.map((p) => toPayment(p, patients, names)),
    };
  },

  async createBill(ctx: AuthedContext, input: CreateBillInput) {
    const patient = await patientsService.brief(ctx, input.patientId);
    return prisma.$transaction(async (tx) => {
      const tariff = await resolveTariff(ctx, patient, input.tariffId, input.tariffOverrideReason, tx);
      const lines = await priceItems(ctx, input.items, tx, [], tariff?.rates);
      assertDiscountReason(lines, input.discountReason);
      const totals = billTotals(lines);
      const bill = await repo.createBill(
        {
          ...scope(ctx),
          ...stamp(ctx),
          patientId: patient.id,
          note: input.note,
          discountReason: lines.some((l) => l.discountMinor > 0) ? input.discountReason : null,
          tariffOverrideReason: tariff?.overridden ? input.tariffOverrideReason : null,
          ...totals,
          ...payerColumns(tariff, totals.totalMinor),
          items: { create: lines.map((l, position) => ({ ...scope(ctx), ...stamp(ctx), ...l, position })) },
        },
        tx,
      );
      await auditService.record(
        ctx,
        { action: 'create', entity: 'bill', entityId: bill.id, patientId: patient.id, summary: `Started a bill of ${rupees(bill.totalMinor)} for ${patient.fullName} (${patient.mrn})${tariff ? ` on tariff ${tariff.name}${tariff.overridden ? ` (chosen by hand: ${input.tariffOverrideReason})` : ''}` : ''}` },
        tx,
      );
      return this.billDetail(ctx, bill, tx);
    });
  },

  // For OPD (and lab walk-ins), inside its transaction: a draft with the doctor's fee and the tests ordered.
  async createVisitBill(ctx: AuthedContext, input: { patientId: string; note: string; fee: { name: string; priceMinor: number } | null; serviceIds: string[] }, tx: Db) {
    return draftFromServices(ctx, { ...input, source: 'OPD' }, tx);
  },

  // For IPD, inside the admission's transaction: the empty running bill of a stay.
  async createRunningBill(ctx: AuthedContext, input: { patientId: string; note: string }, tx: Db) {
    return draftFromServices(ctx, { ...input, fee: null, serviceIds: [], source: 'IPD' }, tx);
  },

  // For Pharmacy, inside its transaction: a draft bill for a sale/dispense.
  async createSaleBill(
    ctx: AuthedContext,
    input: {
      patientId: string;
      note: string;
      items: Array<{
        code: string;
        name: string;
        category?: string;
        quantity: number;
        unitPriceMinor: number;
        discountMinor?: number;
        taxName?: string | null;
        taxRateBasisPoints?: number;
        taxMinor: number;
        totalMinor: number;
      }>;
    },
    tx: Db,
  ) {
    const lines = input.items.map((i, position) => ({
      serviceId: null,
      code: i.code,
      name: i.name,
      category: i.category ?? 'PHARMACY',
      quantity: i.quantity,
      unitPriceMinor: i.unitPriceMinor,
      discountMinor: i.discountMinor ?? 0,
      taxName: i.taxName ?? null,
      taxRateBasisPoints: i.taxRateBasisPoints ?? 0,
      taxMinor: i.taxMinor,
      totalMinor: i.totalMinor,
      position,
    }));
    const subtotalMinor = lines.reduce((sum, l) => sum + l.quantity * l.unitPriceMinor, 0);
    const discountMinor = lines.reduce((sum, l) => sum + l.discountMinor, 0);
    const taxMinor = lines.reduce((sum, l) => sum + l.taxMinor, 0);
    const totalMinor = subtotalMinor - discountMinor + taxMinor;

    const bill = await repo.createBill(
      {
        ...scope(ctx),
        ...stamp(ctx),
        source: 'PHARMACY',
        patientId: input.patientId,
        note: input.note,
        subtotalMinor,
        discountMinor,
        taxMinor,
        totalMinor,
        items: {
          create: lines.map((l) => ({
            ...scope(ctx),
            ...stamp(ctx),
            ...l,
          })),
        },
      },
      tx,
    );
    await auditService.record(
      ctx,
      {
        action: 'create',
        entity: 'bill',
        entityId: bill.id,
        patientId: input.patientId,
        summary: `Made a draft bill of ${rupees(bill.totalMinor)} for pharmacy sale from ${input.note}`,
      },
      tx,
    );
    return bill.id;
  },

  async updateBill(ctx: AuthedContext, id: string, input: UpdateBillInput) {
    return prisma.$transaction(async (tx) => {
      const before = await billOrThrow(ctx, id, tx);
      assertVersion('bill', before, input.version);
      if (before.status !== 'DRAFT') throw businessRule('BILL_NOT_DRAFT', 'Only a draft bill can be changed. A final bill is corrected with a refund or by cancelling it.');

      const tariff = before.tariffId ? await resolveTariff(ctx, null, before.tariffId, null, tx, { keep: true }) : null;
      const lines = input.items ? coverLines(before, await priceItems(ctx, input.items, tx, before.items, tariff?.rates)) : before.items;
      const discountReason = input.discountReason !== undefined ? input.discountReason : before.discountReason;
      assertDiscountReason(lines as PricedLine[], discountReason);
      if (input.items) {
        await repo.replaceItems(id, lines.map((l, position) => ({ ...scope(ctx), ...stamp(ctx), ...(l as PricedLine), billId: id, position })), tx);
      }
      const after = await repo.updateBill(
        id,
        {
          note: input.note,
          discountReason: lines.some((l) => l.discountMinor > 0) ? discountReason : null,
          ...billTotals(lines),
          ...(tariff ? { payerShareMinor: payerColumns(tariff, billTotals(lines).totalMinor).payerShareMinor } : {}),
          updatedBy: ctx.user.id,
        },
        tx,
        input.version,
      );
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'bill',
          entityId: id,
          patientId: before.patientId,
          summary: 'Changed a draft bill',
          changes: before.totalMinor !== after.totalMinor ? { totalMinor: { from: before.totalMinor, to: after.totalMinor } } : null,
        },
        tx,
      );
      return this.billDetail(ctx, after, tx);
    });
  },

  // Numbers the bill (BILL-26-27-00042) and freezes it. A discount needs an approver.
  async finaliseBill(ctx: AuthedContext, id: string, input: { version: number }) {
    return prisma.$transaction(async (tx) => {
      const before = await billOrThrow(ctx, id, tx);
      assertVersion('bill', before, input.version);
      if (before.status !== 'DRAFT') throw businessRule('BILL_NOT_DRAFT', 'This bill is already final or cancelled.');
      assertNotRunningBill(before);
      if (before.items.length === 0) throw businessRule('BILL_EMPTY', 'Add at least one service before finalising.');
      const discounted = before.discountMinor > 0;
      if (discounted && !ctx.user.permissions.has('billing.discount.approve')) {
        throw new AppError(403, 'DISCOUNT_APPROVAL_REQUIRED', `This bill has a discount of ${rupees(before.discountMinor)}. Ask someone who can approve discounts to finalise it.`);
      }
      const billNumber = await settingsService.nextId(ctx, 'bill', tx);
      const after = await repo.updateBill(
        id,
        {
          status: 'FINAL',
          billNumber,
          finalisedAt: new Date(),
          finalisedBy: ctx.user.id,
          discountApprovedBy: discounted ? ctx.user.id : null,
          updatedBy: ctx.user.id,
        },
        tx,
        input.version,
      );
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'bill',
          entityId: id,
          patientId: before.patientId,
          summary: `Finalised ${billNumber} for ${rupees(after.totalMinor)}${discounted ? `, approving a discount of ${rupees(after.discountMinor)}` : ''}`,
          changes: { status: { from: 'DRAFT', to: 'FINAL' }, billNumber: { from: null, to: billNumber } },
        },
        tx,
      );
      return this.billDetail(ctx, after, tx);
    });
  },

  // Bills are never deleted. A draft can be dropped by whoever makes bills; a final bill only by
  // someone allowed to cancel bills, and only once its money has been refunded.
  async cancelBill(ctx: AuthedContext, id: string, input: CancelBillInput) {
    return prisma.$transaction(async (tx) => {
      const before = await billOrThrow(ctx, id, tx);
      assertVersion('bill', before, input.version);
      if (before.status === 'CANCELLED') throw businessRule('BILL_CANCELLED', 'This bill is already cancelled.');
      assertNotRunningBill(before);
      if (before.status === 'FINAL') {
        if (!ctx.user.permissions.has('billing.bills.cancel')) throw forbidden('Only someone allowed to cancel final bills can do this.');
        if (before.paidMinor > 0) {
          throw businessRule('BILL_HAS_PAYMENTS', `${rupees(before.paidMinor)} has been paid on this bill. Refund it first, then cancel the bill.`);
        }
      }
      const after = await repo.updateBill(
        id,
        { status: 'CANCELLED', cancelledAt: new Date(), cancelledBy: ctx.user.id, cancelReason: input.reason, updatedBy: ctx.user.id },
        tx,
        input.version,
      );
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'bill',
          entityId: id,
          patientId: before.patientId,
          summary: `Cancelled ${before.billNumber ?? 'a draft bill'}: ${input.reason}`,
          changes: { status: { from: before.status, to: 'CANCELLED' } },
        },
        tx,
      );
      // OPD frees the visit so a new bill can be made for it.
      await publish(ctx, { name: 'BillingBillCancelled', billId: id, source: before.source, patientId: before.patientId, branchId: ctx.user.branchId, hospitalId: ctx.user.hospitalId }, tx);
      return this.billDetail(ctx, after, tx);
    });
  },

  // ---- Payments, deposits and refunds ----

  // With `outerTx` (payment links), the payment joins the caller's transaction.
  async recordPayment(ctx: AuthedContext, input: CreatePaymentInput, outerTx?: Db) {
    if (input.kind === 'REFUND' && !ctx.user.permissions.has('billing.refunds.create')) throw forbidden('Only someone allowed to give refunds can do this.');
    if (input.kind === 'PAYMENT' && !input.billId) throw businessRule('INVALID_PAYMENT', 'Choose the bill this payment is for.');
    if (input.kind === 'DEPOSIT' && input.billId) throw businessRule('INVALID_PAYMENT', 'An advance deposit is not for one bill. Take it without a bill.');
    if (input.mode === 'ADVANCE' && input.kind === 'DEPOSIT') throw businessRule('INVALID_PAYMENT', 'A deposit is paid in cash, card, UPI or bank transfer.');
    if (input.mode === 'ADVANCE' && input.kind === 'REFUND' && !input.billId) throw businessRule('INVALID_PAYMENT', 'A refund from the deposit is paid in cash, card, UPI or bank transfer.');

    const patient = await patientsService.brief(ctx, input.patientId);
    const run = async (tx: Db) => {
      await repo.lockPatientAccount(patient.id, tx);
      const bill = input.billId ? await billOrThrow(ctx, input.billId, tx) : null;
      if (bill && bill.patientId !== patient.id) throw businessRule('INVALID_PAYMENT', 'This bill belongs to another patient.');
      if (bill && bill.status !== 'FINAL') throw businessRule('BILL_NOT_FINAL', 'Finalise the bill before taking payment on it.');

      // Paying from the deposit, or refunding from it, needs enough in it.
      const fromDeposit = (input.kind === 'PAYMENT' && input.mode === 'ADVANCE') || (input.kind === 'REFUND' && !bill);
      if (fromDeposit) {
        const balance = await repo.depositBalance(ctx.user.branchId, patient.id, tx);
        if (input.amountMinor > balance) throw businessRule('NOT_ENOUGH_DEPOSIT', `The deposit holds ${rupees(balance)}.`);
      }
      if (bill) {
        const change = input.kind === 'PAYMENT' ? input.amountMinor : -input.amountMinor;
        if (!(await repo.changePaid(bill.id, change, tx))) {
          const latest = await billOrThrow(ctx, bill.id, tx);
          throw input.kind === 'PAYMENT'
            ? businessRule('AMOUNT_OVER_BALANCE', `The balance due on ${latest.billNumber} is ${rupees(dueOf(latest))}.`)
            : businessRule('AMOUNT_OVER_BALANCE', `Only ${rupees(latest.paidMinor)} has been paid on ${latest.billNumber}.`);
        }
      }

      const receiptNumber = await settingsService.nextId(ctx, 'receipt', tx);
      const payment = await repo.createPayment(
        {
          ...scope(ctx),
          ...stamp(ctx),
          receiptNumber,
          patientId: patient.id,
          billId: bill?.id ?? null,
          kind: input.kind,
          mode: input.mode,
          amountMinor: input.amountMinor,
          reference: input.reference,
          note: input.note,
        },
        tx,
      );
      const what = { PAYMENT: `Took ${rupees(input.amountMinor)} on ${bill?.billNumber}`, DEPOSIT: `Took a deposit of ${rupees(input.amountMinor)}`, REFUND: `Refunded ${rupees(input.amountMinor)}${bill ? ` on ${bill.billNumber}` : ' from the deposit'}` }[input.kind];
      await auditService.record(
        ctx,
        { action: 'create', entity: 'payment', entityId: payment.id, patientId: patient.id, summary: `${what} (${receiptNumber}, ${input.mode.toLowerCase().replace('_', ' ')}) for ${patient.fullName} (${patient.mrn})` },
        tx,
      );
      return payment;
    };
    const payment = outerTx ? await run(outerTx) : await prisma.$transaction(run);
    const names = await usersService.names(ctx, [payment.createdBy]);
    return toPayment(payment, new Map([[patient.id, patient]]), names);
  },

  async listPayments(ctx: AuthedContext, query: ListPaymentsQuery) {
    const range = await hospitalDayRange(ctx, query.from, query.to);
    const { rows, total } = await repo.listPayments(ctx.user.branchId, query, range);
    const [patients, names] = await Promise.all([patientsService.briefs(ctx, rows.map((r) => r.patientId)), usersService.names(ctx, rows.map((r) => r.createdBy))]);
    if (query.patientId) {
      const patient = patients.get(query.patientId);
      await readPatient(ctx, query.patientId, `Viewed receipts of ${patient ? `${patient.fullName} (${patient.mrn})` : 'a patient'}`);
    }
    return toPage(rows.map((r) => toPayment(r, patients, names)), total, query);
  },

  // One receipt, for printing. A read of the patient's record, so it is audited.
  async getPayment(ctx: AuthedContext, id: string) {
    const payment = await repo.findPayment(ctx.user.branchId, id);
    if (!payment) throw notFound('Receipt');
    const [patients, names] = await Promise.all([patientsService.briefs(ctx, [payment.patientId]), usersService.names(ctx, [payment.createdBy])]);
    const result = toPayment(payment, patients, names);
    await auditService.record(ctx, {
      action: 'read',
      entity: 'payment',
      entityId: id,
      patientId: payment.patientId,
      summary: `Viewed receipt ${payment.receiptNumber} of ${result.patient.fullName} (${result.patient.mrn})`,
    });
    return result;
  },

  // ---- A patient's account ----

  async patientAccount(ctx: AuthedContext, patientId: string) {
    const patient = await patientsService.brief(ctx, patientId);
    const [totals, depositBalanceMinor] = await Promise.all([repo.accountTotals(ctx.user.branchId, patientId), repo.depositBalance(ctx.user.branchId, patientId)]);
    await readPatient(ctx, patientId, `Viewed the account of ${patient.fullName} (${patient.mrn})`);
    return { ...totals, dueMinor: totals.billedMinor - totals.paidMinor, depositBalanceMinor };
  },

  async patientServices(ctx: AuthedContext, patientId: string, query: PatientServicesQuery) {
    const patient = await patientsService.brief(ctx, patientId);
    const { rows, total } = await repo.servicesUsed(ctx.user.branchId, patientId, query);
    await readPatient(ctx, patientId, `Viewed services billed to ${patient.fullName} (${patient.mrn})`);
    return toPage(
      rows.map((r) => ({ id: r.id, bill: r.bill, code: r.code, name: r.name, category: r.category, quantity: r.quantity, totalMinor: r.totalMinor, at: r.createdAt })),
      total,
      query,
    );
  },

  // ---- For the patient portal (read-only; the portal module audits the read) ----

  async portalView(ctx: AuthedContext, patientId: string) {
    const [totals, depositBalanceMinor, bills, payments] = await Promise.all([
      repo.accountTotals(ctx.user.branchId, patientId),
      repo.depositBalance(ctx.user.branchId, patientId),
      repo.finalBillsFor(ctx.user.branchId, patientId),
      repo.paymentsFor(ctx.user.branchId, patientId),
    ]);
    return {
      account: { ...totals, dueMinor: totals.billedMinor - totals.paidMinor, depositBalanceMinor },
      bills: bills.map((b) => ({ id: b.id, billNumber: b.billNumber, finalisedAt: b.finalisedAt, totalMinor: b.totalMinor, paidMinor: b.paidMinor, dueMinor: dueOf(b), items: b.items })),
      payments: payments.map((p) => ({ receiptNumber: p.receiptNumber, kind: p.kind, mode: p.mode, amountMinor: p.amountMinor, receivedAt: p.receivedAt, billNumber: p.bill?.billNumber ?? null })),
    };
  },

  // ---- For IPD: the running bill of an admission, always inside IPD's transaction ----

  // An advance deposit taken at admission, saved in the admission's transaction so the admission,
  // the bed and the deposit stand or fall together.
  async takeDeposit(ctx: AuthedContext, input: { patientId: string; amountMinor: number; mode: 'CASH' | 'CARD' | 'UPI' | 'BANK_TRANSFER'; note: string }, tx: Db) {
    const patient = await patientsService.brief(ctx, input.patientId, tx);
    await repo.lockPatientAccount(patient.id, tx);
    const receiptNumber = await settingsService.nextId(ctx, 'receipt', tx);
    const payment = await repo.createPayment(
      { ...scope(ctx), ...stamp(ctx), receiptNumber, patientId: patient.id, billId: null, kind: 'DEPOSIT', mode: input.mode, amountMinor: input.amountMinor, reference: null, note: input.note },
      tx,
    );
    await auditService.record(
      ctx,
      { action: 'create', entity: 'payment', entityId: payment.id, patientId: patient.id, summary: `Took a deposit of ${rupees(input.amountMinor)} (${receiptNumber}, ${input.mode.toLowerCase().replace('_', ' ')}) for ${patient.fullName} (${patient.mrn})` },
      tx,
    );
    return { id: payment.id, receiptNumber };
  },

  async depositBalance(ctx: AuthedContext, patientId: string, db: Db = prisma) {
    return repo.depositBalance(ctx.user.branchId, patientId, db);
  },

  // The bill with its live lines, what was paid and how much of that came from the deposit.
  // The caller audits the read of the patient record.
  async runningBill(ctx: AuthedContext, billId: string, db: Db = prisma) {
    const bill = await billOrThrow(ctx, billId, db);
    const payments = await repo.paymentsForBill(bill.id, db);
    const depositAppliedMinor = payments.reduce(
      (sum, p) => (p.mode !== 'ADVANCE' ? sum : p.kind === 'PAYMENT' ? sum + p.amountMinor : p.kind === 'REFUND' ? sum - p.amountMinor : sum),
      0,
    );
    return {
      id: bill.id,
      patientId: bill.patientId,
      billNumber: bill.billNumber,
      status: bill.status,
      items: bill.items.map((i) => ({ id: i.id, code: i.code, name: i.name, category: i.category, quantity: i.quantity, unitPriceMinor: i.unitPriceMinor, taxMinor: i.taxMinor, totalMinor: i.totalMinor })),
      subtotalMinor: bill.subtotalMinor,
      discountMinor: bill.discountMinor,
      taxMinor: bill.taxMinor,
      totalMinor: bill.totalMinor,
      paidMinor: bill.paidMinor,
      dueMinor: dueOf(bill),
      depositAppliedMinor,
      version: bill.version,
    };
  },

  // For Pharmacy ward indents, inside its transaction: adds medicine lines to a draft running bill
  // and takes returned medicines off it (from the newest matching PHARMACY lines). The bill row is
  // claimed before its lines are read, so this and an IPD finalise run one after the other.
  // Returns false, changing nothing, once the bill is no longer a draft.
  async changeRunningBill(
    ctx: AuthedContext,
    billId: string,
    change: {
      summary: string;
      add?: { code: string; name: string; quantity: number; unitPriceMinor: number; tax: { name: string; rateBasisPoints: number } | null }[];
      credit?: { code: string; unitPriceMinor: number; quantity: number }[];
    },
    tx: Db,
  ) {
    if ((await billOrThrow(ctx, billId, tx)).status !== 'DRAFT') return false;
    const before = await repo.updateBill(billId, { updatedBy: ctx.user.id }, tx);
    if (before.status !== 'DRAFT') return false;
    const taxOf = (l: { taxName: string | null; taxRateBasisPoints: number }) => (l.taxName ? { name: l.taxName, rateBasisPoints: l.taxRateBasisPoints } : null);
    let lines: (Omit<PricedLine, 'serviceId'> & { serviceId: string | null; includedInPackage?: boolean })[] = before.items.map((i) => ({
      serviceId: i.serviceId,
      includedInPackage: i.includedInPackage,
      code: i.code,
      name: i.name,
      category: i.category,
      hsnSac: i.hsnSac,
      quantity: i.quantity,
      unitPriceMinor: i.unitPriceMinor,
      discountMinor: i.discountMinor,
      taxName: i.taxName,
      taxRateBasisPoints: i.taxRateBasisPoints,
      taxMinor: i.taxMinor,
      totalMinor: i.totalMinor,
    }));
    for (const c of change.credit ?? []) {
      let left = c.quantity;
      for (let n = lines.length - 1; n >= 0 && left > 0; n--) {
        const l = lines[n]!;
        if (l.category !== 'PHARMACY' || l.code !== c.code || l.unitPriceMinor !== c.unitPriceMinor || l.quantity === 0) continue;
        const take = Math.min(left, l.quantity);
        left -= take;
        const quantity = l.quantity - take;
        const service = { id: l.serviceId, code: l.code, name: l.name, category: l.category, hsnSac: l.hsnSac, priceMinor: l.unitPriceMinor, tax: taxOf(l) };
        lines[n] = quantity === 0 ? { ...l, quantity: 0 } : priceLine(service, quantity, Math.min(l.discountMinor, quantity * l.unitPriceMinor));
      }
      if (left > 0) throw businessRule('CREDIT_OVER_BILL', 'The running bill has fewer of these medicines than are being returned.');
    }
    lines = lines.filter((l) => l.quantity > 0);
    for (const a of change.add ?? []) lines.push(priceLine({ id: null, code: a.code, name: a.name, category: 'PHARMACY', priceMinor: a.unitPriceMinor, tax: a.tax }, a.quantity, 0));
    const totals = billTotals(lines);
    await repo.replaceItems(billId, lines.map((l, position) => ({ ...scope(ctx), ...stamp(ctx), ...l, billId, position })), tx);
    const after = await repo.updateBill(billId, { ...totals, payerShareMinor: await payerShareFor(ctx, before, totals.totalMinor, tx), updatedBy: ctx.user.id }, tx);
    await auditService.record(
      ctx,
      { action: 'update', entity: 'bill', entityId: billId, patientId: before.patientId, summary: `${change.summary}: the running bill is now ${rupees(after.totalMinor)}` },
      tx,
    );
    return true;
  },

  // Replaces the room-charge lines (category ROOM) of a draft running bill with the ones given,
  // keeps every other line (tests, medicines ...), and finalises it with a bill number.
  async finaliseRunningBill(
    ctx: AuthedContext,
    billId: string,
    roomLines: { code: string; name: string; quantity: number; unitPriceMinor: number; tax: { name: string; rateBasisPoints: number } | null }[],
    tx: Db,
  ) {
    const before = await billOrThrow(ctx, billId, tx);
    if (before.status !== 'DRAFT') throw businessRule('BILL_NOT_DRAFT', 'This bill is already final or cancelled.');
    const kept = before.items.filter((i) => i.category !== 'ROOM');
    const rooms = roomLines.map((r) => priceLine({ id: null, code: r.code, name: r.name, category: 'ROOM', priceMinor: r.unitPriceMinor, tax: r.tax }, r.quantity, 0));
    const lines = [...kept, ...rooms];
    const totals = billTotals(lines);
    const discounted = totals.discountMinor > 0;
    if (discounted && !ctx.user.permissions.has('billing.discount.approve')) {
      throw new AppError(403, 'DISCOUNT_APPROVAL_REQUIRED', `This bill has a discount of ${rupees(totals.discountMinor)}. Ask someone who can approve discounts to finalise it.`);
    }
    await repo.replaceItems(
      billId,
      lines.map((l, position) => ({
        ...scope(ctx),
        ...stamp(ctx),
        billId,
        position,
        serviceId: l.serviceId,
        code: l.code,
        name: l.name,
        category: l.category,
        hsnSac: l.hsnSac,
        quantity: l.quantity,
        unitPriceMinor: l.unitPriceMinor,
        discountMinor: l.discountMinor,
        taxName: l.taxName,
        taxRateBasisPoints: l.taxRateBasisPoints,
        taxMinor: l.taxMinor,
        totalMinor: l.totalMinor,
        includedInPackage: 'includedInPackage' in l ? Boolean(l.includedInPackage) : false,
      })),
      tx,
    );
    const billNumber = await settingsService.nextId(ctx, 'bill', tx);
    const after = await repo.updateBill(
      billId,
      { ...totals, payerShareMinor: await payerShareFor(ctx, before, totals.totalMinor, tx), status: 'FINAL', billNumber, finalisedAt: new Date(), finalisedBy: ctx.user.id, discountApprovedBy: discounted ? ctx.user.id : null, updatedBy: ctx.user.id },
      tx,
      before.version,
    );
    await auditService.record(
      ctx,
      {
        action: 'update',
        entity: 'bill',
        entityId: billId,
        patientId: before.patientId,
        summary: `Finalised the inpatient bill ${billNumber} for ${rupees(after.totalMinor)}`,
        changes: { status: { from: 'DRAFT', to: 'FINAL' }, billNumber: { from: null, to: billNumber } },
      },
      tx,
    );
    return this.runningBill(ctx, billId, tx);
  },

  // Pays as much of a final bill as the patient's deposit holds (mode ADVANCE, its own receipt).
  // Returns the amount applied; 0 when nothing is due or the deposit is empty.
  async applyDeposit(ctx: AuthedContext, billId: string, tx: Db) {
    const bill = await billOrThrow(ctx, billId, tx);
    await repo.lockPatientAccount(bill.patientId, tx);
    if (bill.status !== 'FINAL') throw businessRule('BILL_NOT_FINAL', 'Finalise the bill before using the deposit on it.');
    const balance = await repo.depositBalance(ctx.user.branchId, bill.patientId, tx);
    const amountMinor = Math.min(balance, dueOf(bill));
    if (amountMinor <= 0) return 0;
    if (!(await repo.changePaid(bill.id, amountMinor, tx))) throw businessRule('AMOUNT_OVER_BALANCE', 'The bill changed while the deposit was being used. Try again.');
    const receiptNumber = await settingsService.nextId(ctx, 'receipt', tx);
    const payment = await repo.createPayment(
      { ...scope(ctx), ...stamp(ctx), receiptNumber, patientId: bill.patientId, billId: bill.id, kind: 'PAYMENT', mode: 'ADVANCE', amountMinor, reference: null, note: `Deposit used on ${bill.billNumber}` },
      tx,
    );
    await auditService.record(
      ctx,
      { action: 'create', entity: 'payment', entityId: payment.id, patientId: bill.patientId, summary: `Used ${rupees(amountMinor)} of the deposit on ${bill.billNumber} (${receiptNumber})` },
      tx,
    );
    return amountMinor;
  },

  // ---- Shared: add one charge to a patient's open bill ----

  // For diet, ambulance, blood bank, insurance ...: adds one service-master line to the patient's
  // open bill: the running IPD bill, else the open OPD draft, else a new OPD draft. Priced on the
  // bill's tariff; a service the bill's package covers goes in at zero. Runs in `tx` when given.
  // Returns the bill id and the line as charged.
  async addCharge(ctx: AuthedContext, input: AddChargeInput, tx?: Db) {
    if (!Number.isInteger(input.quantity) || input.quantity <= 0) throw businessRule('INVALID_QUANTITY', 'Charge a whole quantity above 0.');
    const run = async (db: Db) => {
      const serviceId = await chargeService(ctx, input, db);
      const running = await packagesRepository.findOpenDraft(ctx.user.branchId, input.patientId, 'IPD', db);
      if (input.admissionId && !running) throw businessRule('NO_RUNNING_BILL', 'This inpatient stay has no open running bill to charge.');
      const open = running ?? (await packagesRepository.findOpenDraft(ctx.user.branchId, input.patientId, 'OPD', db));
      const billId = open?.id ?? (await draftFromServices(ctx, { patientId: input.patientId, note: input.note, fee: null, serviceIds: [], source: 'OPD' }, db));
      // Claim the bill row first, so this and a finalise or another charge run one after the other.
      const before = await repo.updateBill(billId, { updatedBy: ctx.user.id }, db);
      if (before.status !== 'DRAFT') throw businessRule('BILL_NOT_DRAFT', 'The patient\'s bill was just finalised. Try again to start a new one.');
      const tariff = before.tariffId ? await resolveTariff(ctx, null, before.tariffId, null, db, { keep: true }) : null;
      const priced = await priceItems(ctx, [{ serviceId, quantity: input.quantity, discountMinor: 0 }], db, [], tariff?.rates);
      const added = coverLines({ ...before, packageIncludes: remainingIncludes(before.packageIncludes, before.items) as never }, priced);
      const after = await saveDraftLines(ctx, before, [...before.items.map(keptLine), ...added], {}, undefined, db);
      const what = added.map((l) => `${l.quantity} x ${l.name}${l.includedInPackage ? ' (in package)' : ''}`).join(', ');
      await auditService.record(
        ctx,
        { action: 'update', entity: 'bill', entityId: billId, patientId: before.patientId, summary: `${input.source} added ${what}${input.visitId ? ` for visit ${input.visitId}` : ''}: ${input.note}. The bill is now ${rupees(after.totalMinor)}` },
        db,
      );
      return { billId, lines: added };
    };
    return tx ? run(tx) : prisma.$transaction(run);
  },

  // ---- Daily collection ----

  // What each payment mode took in and paid out on a day, for closing the cash drawer.
  async collections(ctx: AuthedContext, date: string) {
    const { timezone } = await settingsService.getHospitalSummary(ctx.user.hospitalId);
    const rows = await repo.collectionsByMode(ctx.user.branchId, dayRangeIn(timezone, date));
    const byMode = rows
      .map((r) => {
        const receivedMinor = Number(r.received ?? 0);
        const refundedMinor = Number(r.refunded ?? 0);
        return { mode: r.mode, receivedMinor, refundedMinor, netMinor: receivedMinor - refundedMinor, count: Number(r.count) };
      })
      .sort((a, b) => a.mode.localeCompare(b.mode));
    // ADVANCE only moves money inside the hospital's books.
    const money = byMode.filter((m) => m.mode !== 'ADVANCE');
    const receivedMinor = money.reduce((sum, m) => sum + m.receivedMinor, 0);
    const refundedMinor = money.reduce((sum, m) => sum + m.refundedMinor, 0);
    return { date, byMode, receivedMinor, refundedMinor, netMinor: receivedMinor - refundedMinor };
  },

  // ---- For reports (read-only; the reports module audits what it shows) ----

  // Revenue lines of bills finalised in [start, end), summed per bill and service.
  async revenueLines(ctx: AuthedContext, range: Required<DateRange>) {
    const rows = await repo.revenueLines(ctx.user.branchId, range);
    return rows.map((r) => ({ billId: r.billId, serviceId: r.serviceId, code: r.code, name: r.name, category: r.category, quantity: Number(r.quantity), totalMinor: Number(r.total) }));
  },

  // Final bills with a balance, from the bills' own paid amounts, with the patient.
  async pendingDues(
    ctx: AuthedContext,
    query: { page: number; pageSize: number; search?: string; sort?: { field: 'dueMinor' | 'finalisedAt' | 'billNumber'; direction: 'asc' | 'desc' } },
    finalised: DateRange,
  ) {
    const { rows, total, dueMinor } = await repo.pendingDues(ctx.user.branchId, { ...query, skip: (query.page - 1) * query.pageSize, take: query.pageSize }, finalised);
    const patients = await patientsService.briefs(ctx, rows.map((r) => r.patientId));
    return {
      rows: rows.map((r) => ({
        billId: r.id,
        billNumber: r.billNumber,
        patient: patientRef(r.patientId, patients),
        finalisedAt: r.finalisedAt,
        totalMinor: r.totalMinor,
        paidMinor: r.paidMinor,
        dueMinor: r.totalMinor - r.creditedMinor - r.paidMinor,
      })),
      total,
      dueMinor,
    };
  },

  async billNumber(ctx: AuthedContext, billId: string, db: Db = prisma) {
    const bill = await repo.findBill(ctx.user.branchId, billId, db);
    return bill?.billNumber ?? null;
  },
};
