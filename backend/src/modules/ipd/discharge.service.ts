import { auditService } from '../../audit/index.ts';
import { AppError, businessRule } from '../../common/errors.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import { bedsService } from '../beds/index.ts';
import { billingService } from '../billing/index.ts';
import { ipdRepository as repo } from './ipd.repository.ts';
import type { CreateIpdDischargeSummaryInput, DischargeIpdAdmissionInput, FinaliseIpdBillInput } from './ipd.schemas.ts';
import { admissionOrThrow, assertOpen, claimFailed, readAudit, rupees, scope, stamp, type Admission } from './ipd.shared.ts';
import { admissionsService } from './admissions.service.ts';

// Room charge lines as the running bill will carry them.
function roomBillLines(lines: Awaited<ReturnType<typeof bedsService.chargeableDays>>['lines']) {
  return lines.map((l) => ({
    code: `ROOM-${l.bedType}`,
    name: `Room charge, ${l.wardName} bed ${l.bedCode} (${l.from === l.to ? l.from : `${l.from} to ${l.to}`})`,
    quantity: l.days,
    unitPriceMinor: l.dailyRateMinor,
    tax: l.taxPercent > 0 ? { name: `GST ${l.taxPercent}%`, rateBasisPoints: l.taxPercent * 100 } : null,
  }));
}

export const dischargeService = {
  // ---- Running bill -------------------------------------------------------------------------

  // What the stay costs so far: lines already on the running bill (tests, medicines ...), room
  // charges counted from the bed assignments up to now, and the deposit held. Once the bill is
  // final it shows the bill as it was finalised.
  async getRunningBill(ctx: AuthedContext, id: string) {
    const admission = await admissionOrThrow(ctx, id);
    const data = await this.billView(ctx, admission);
    await readAudit(ctx, admission, 'the running bill');
    return { data };
  },

  async billView(ctx: AuthedContext, admission: Admission, db: Db = prisma) {
    const [bill, depositBalanceMinor] = await Promise.all([
      admission.billId ? billingService.runningBill(ctx, admission.billId, db) : Promise.resolve(null),
      billingService.depositBalance(ctx, admission.patientId, db),
    ]);
    const final = bill !== null && bill.status !== 'DRAFT';
    const rooms = await bedsService.chargeableDays(ctx, admission.id, admission.dischargedAt ?? new Date(), db);

    const items = (bill?.items ?? []).filter((i) => final || i.category !== 'ROOM');
    const otherItems = items.filter((i) => i.category !== 'ROOM');
    const itemsTotalMinor = otherItems.reduce((sum, i) => sum + i.totalMinor, 0);
    const roomChargesTotalMinor = final
      ? items.filter((i) => i.category === 'ROOM').reduce((sum, i) => sum + i.totalMinor, 0)
      : rooms.totalMinor;
    const totalMinor = final ? bill.totalMinor : itemsTotalMinor + roomChargesTotalMinor;
    const paidMinor = bill?.paidMinor ?? 0;
    // Before finalising, the deposit that would be used; after, what was used.
    const depositAppliedMinor = final ? bill.depositAppliedMinor : Math.min(depositBalanceMinor, totalMinor);
    const balanceDueMinor = final ? bill.dueMinor : Math.max(0, totalMinor - depositAppliedMinor);

    return {
      admissionId: admission.id,
      patientId: admission.patientId,
      admissionVersion: admission.version,
      billId: admission.billId,
      billNumber: bill?.billNumber ?? null,
      billStatus: bill?.status ?? 'NONE',
      items: otherItems.map((i) => ({ id: i.id, code: i.code, name: i.name, category: i.category, quantity: i.quantity, unitPriceMinor: i.unitPriceMinor, totalMinor: i.totalMinor })),
      itemsTotalMinor,
      roomCharges: rooms.lines.map((l) => ({
        bedCode: l.bedCode,
        bedType: l.bedType,
        wardName: l.wardName,
        from: l.from,
        to: l.to,
        days: l.days,
        dailyRateMinor: l.dailyRateMinor,
        taxPercent: l.taxPercent,
        tariffMissing: l.tariffMissing,
        amountMinor: l.amountMinor,
      })),
      roomChargesTotalMinor,
      estimatedTotalMinor: totalMinor,
      paidMinor,
      depositBalanceMinor,
      depositAppliedMinor,
      balanceDueMinor,
    };
  },

  // Finalises the running bill with the room charges up to now and uses the deposit on it, inside
  // the caller's transaction. Returns the bill as finalised.
  async finaliseInTx(ctx: AuthedContext, admission: Admission, tx: Db) {
    let billId = admission.billId;
    if (!billId) {
      billId = await billingService.createRunningBill(ctx, { patientId: admission.patientId, note: `Inpatient stay ${admission.admissionNumber}` }, tx);
      await repo.updateAdmission(admission.id, { billId, updatedBy: ctx.user.id }, tx);
    }
    let bill = await billingService.runningBill(ctx, billId, tx);
    if (bill.status === 'CANCELLED') {
      throw businessRule('BILL_CANCELLED', 'The bill of this stay was cancelled. Ask billing to make a new one before discharge.');
    }
    if (bill.status === 'DRAFT') {
      const rooms = await bedsService.chargeableDays(ctx, admission.id, new Date(), tx);
      bill = await billingService.finaliseRunningBill(ctx, billId, roomBillLines(rooms.lines), tx);
    }
    const appliedNow = await billingService.applyDeposit(ctx, billId, tx);
    if (appliedNow > 0) bill = await billingService.runningBill(ctx, billId, tx);
    return { bill, appliedNow };
  },

  // Step two of discharge: the final bill, with the deposit applied. Needs the signed summary.
  async finaliseBill(ctx: AuthedContext, id: string, input: FinaliseIpdBillInput) {
    return prisma.$transaction(async (tx) => {
      if (!(await repo.claimOpenAdmission(ctx.user.branchId, id, input.version, { updatedBy: ctx.user.id }, tx))) await claimFailed(ctx, id, tx);
      const admission = await admissionOrThrow(ctx, id, tx);
      if (!admission.dischargeSummary) {
        throw businessRule('DISCHARGE_SUMMARY_REQUIRED', 'The doctor must sign the discharge summary before the final bill.');
      }
      const { bill } = await this.finaliseInTx(ctx, admission, tx);
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'ipd_admission',
          entityId: id,
          patientId: admission.patientId,
          summary: `Final bill ${bill.billNumber} of ${rupees(bill.totalMinor)} for admission ${admission.admissionNumber}; deposit used ${rupees(bill.depositAppliedMinor)}, balance ${rupees(bill.dueMinor)}`,
        },
        tx,
      );
      return { data: await this.billView(ctx, await admissionOrThrow(ctx, id, tx), tx) };
    });
  },

  // ---- Discharge summary and discharge ------------------------------------------------------

  async saveDischargeSummary(ctx: AuthedContext, admissionId: string, input: CreateIpdDischargeSummaryInput) {
    const admission = await admissionOrThrow(ctx, admissionId);
    assertOpen(admission, 'Changing the discharge summary');

    return prisma.$transaction(async (tx) => {
      const summary = await repo.upsertDischargeSummary(
        {
          ...scope(ctx),
          ...stamp(ctx),
          admissionId,
          finalDiagnosis: input.finalDiagnosis,
          treatmentGiven: input.treatmentGiven,
          conditionAtDischarge: input.conditionAtDischarge,
          followUpAdvice: input.followUpAdvice ?? null,
          medicinesAdvice: input.medicinesAdvice ?? null,
          signedBy: ctx.user.id,
          signedByName: ctx.user.name,
          signedAt: new Date(),
        },
        tx,
      );
      await auditService.record(
        ctx,
        {
          action: admission.dischargeSummary ? 'update' : 'create',
          entity: 'ipd_discharge_summary',
          entityId: summary.id,
          patientId: admission.patientId,
          summary: `Signed the discharge summary of admission ${admission.admissionNumber}`,
        },
        tx,
      );
      return {
        data: {
          id: summary.id,
          admissionId: summary.admissionId,
          finalDiagnosis: summary.finalDiagnosis,
          treatmentGiven: summary.treatmentGiven,
          conditionAtDischarge: summary.conditionAtDischarge,
          followUpAdvice: summary.followUpAdvice,
          medicinesAdvice: summary.medicinesAdvice,
          signedBy: summary.signedBy,
          signedByName: summary.signedByName,
          signedAt: summary.signedAt.toISOString(),
        },
      };
    });
  },

  // Discharge order: signed summary, final bill, deposit applied, clearance. All in one
  // transaction on the version the user loaded, so two clicks cannot discharge twice. A balance
  // still unpaid needs a reason from someone with ipd.discharge.clear (the route requires it).
  // Clearance releases the bed to cleaning.
  async discharge(ctx: AuthedContext, id: string, input: DischargeIpdAdmissionInput) {
    return prisma.$transaction(async (tx) => {
      if (!(await repo.claimOpenAdmission(ctx.user.branchId, id, input.version, { updatedBy: ctx.user.id }, tx))) await claimFailed(ctx, id, tx);
      const admission = await admissionOrThrow(ctx, id, tx);

      if (!admission.dischargeSummary) {
        throw businessRule('DISCHARGE_SUMMARY_REQUIRED', 'The doctor must sign the discharge summary before the patient is discharged.');
      }

      const { bill } = await this.finaliseInTx(ctx, admission, tx);
      const reason = input.unpaidReason?.trim() || null;
      if (bill.dueMinor > 0 && !reason) {
        throw new AppError(
          422,
          'UNPAID_BALANCE',
          `${rupees(bill.dueMinor)} is still unpaid on ${bill.billNumber}. Take the payment at billing, or record why the patient is cleared anyway.`,
          { billId: bill.id, billNumber: bill.billNumber, dueMinor: bill.dueMinor },
        );
      }

      const dischargedAt = new Date();
      await bedsService.release(ctx, { bedId: admission.bedId, admissionId: admission.id, patientId: admission.patientId, releasedAt: dischargedAt }, tx);
      await repo.updateAdmission(
        id,
        {
          status: 'DISCHARGED',
          dischargedAt,
          dischargedBy: ctx.user.id,
          dischargeReason: bill.dueMinor > 0 ? reason : null,
          updatedBy: ctx.user.id,
        },
        tx,
      );

      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'ipd_admission',
          entityId: id,
          patientId: admission.patientId,
          summary:
            bill.dueMinor > 0
              ? `Discharged admission ${admission.admissionNumber} with ${rupees(bill.dueMinor)} unpaid on ${bill.billNumber}: ${reason}`
              : `Discharged admission ${admission.admissionNumber}; ${bill.billNumber} paid in full`,
          changes: { status: { from: 'ADMITTED', to: 'DISCHARGED' } },
        },
        tx,
      );

      return { data: await admissionsService.detail(ctx, await admissionOrThrow(ctx, id, tx)) };
    });
  },
};
