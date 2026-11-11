import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule, tx } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('./ipd.repository.ts');
vi.mock('../../common/events.ts', () => ({ publish: vi.fn() }));
vi.mock('../beds/index.ts');
vi.mock('../billing/index.ts');
vi.mock('../patients/index.ts');
vi.mock('../../audit/index.ts');
vi.mock('../settings/index.ts');
vi.mock('../auth/index.ts', () => ({
  usersService: { names: vi.fn(async () => new Map([['doc-1', 'Dr. Rao']])) },
}));

import { auditService } from '../../audit/index.ts';
import { publish } from '../../common/events.ts';
import { bedsService } from '../beds/index.ts';
import { billingService } from '../billing/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { ipdRepository as repo } from './ipd.repository.ts';
import { ipdService } from './ipd.service.ts';

const ctx = makeCtx(['ipd.read', 'ipd.admit', 'ipd.discharge.clear']);

const summary = {
  id: 'sum-1',
  admissionId: 'adm-1',
  finalDiagnosis: 'Pneumonia',
  treatmentGiven: 'IV antibiotics',
  conditionAtDischarge: 'Stable',
  followUpAdvice: null,
  medicinesAdvice: null,
  signedBy: 'doc-1',
  signedByName: 'Dr. Rao',
  signedAt: new Date('2026-11-05T05:00:00Z'),
};

function admission(over: Record<string, unknown> = {}) {
  return {
    id: 'adm-1',
    hospitalId: ctx.user.hospitalId,
    branchId: ctx.user.branchId,
    admissionNumber: 'IPD-000001',
    patientId: 'pat-1',
    admittingDoctorId: 'doc-1',
    departmentId: null,
    source: 'DIRECT',
    sourceVisitId: null,
    reason: 'Fever',
    bedId: 'bed-1',
    billId: 'bill-1',
    status: 'ADMITTED',
    admittedAt: new Date('2026-11-01T05:00:00Z'),
    dischargedAt: null,
    dischargedBy: null,
    dischargeReason: null,
    version: 3,
    dischargeSummary: summary,
    _count: { notes: 0, medicationOrders: 0 },
    ...over,
  } as any;
}

function bill(over: Record<string, unknown> = {}) {
  return {
    id: 'bill-1',
    patientId: 'pat-1',
    billNumber: 'BILL-1',
    status: 'FINAL',
    items: [],
    subtotalMinor: 500_000,
    discountMinor: 0,
    taxMinor: 0,
    totalMinor: 500_000,
    paidMinor: 500_000,
    dueMinor: 0,
    depositAppliedMinor: 200_000,
    version: 2,
    ...over,
  } as any;
}

const rooms = {
  lines: [{ bedId: 'bed-1', bedCode: 'G-01', bedType: 'GENERAL', wardName: 'General', from: '2026-11-01', to: '2026-11-04', days: 4, dailyRateMinor: 100_000, taxPercent: 0, tariffMissing: false, amountMinor: 400_000 }],
  totalDays: 4,
  totalMinor: 400_000,
} as any;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(patientsService.brief).mockResolvedValue({ id: 'pat-1', mrn: 'MRN-1', fullName: 'Asha Patel' } as any);
  vi.mocked(patientsService.briefs).mockResolvedValue(new Map([['pat-1', { id: 'pat-1', mrn: 'MRN-1', fullName: 'Asha Patel' }]]) as any);
  vi.mocked(bedsService.bedsBriefs).mockResolvedValue(new Map([['bed-1', { code: 'G-01', wardId: 'ward-1', wardName: 'General', roomName: 'R1' }]]) as any);
  vi.mocked(bedsService.chargeableDays).mockResolvedValue(rooms);
  vi.mocked(settingsService.nextId).mockResolvedValue('IPD-000001');
  vi.mocked(billingService.createVisitBill).mockResolvedValue('bill-1');
  vi.mocked(repo.createAdmission).mockResolvedValue(admission());
  vi.mocked(repo.findAdmissionById).mockResolvedValue(admission());
  vi.mocked(repo.claimOpenAdmission).mockResolvedValue(true);
});

const admitInput = { patientId: 'pat-1', admittingDoctorId: 'doc-1', bedId: 'bed-1', reason: 'Fever', depositMinor: 200_000, depositMode: 'CASH' as const };

describe('admission', () => {
  it('refuses a second open admission, checked under the patient lock', async () => {
    vi.mocked(repo.findOpenAdmissionForPatient).mockResolvedValueOnce({ id: 'adm-old', admissionNumber: 'IPD-000009' } as any);

    await expect(ipdService.admit(ctx, admitInput)).rejects.toMatchObject({ code: 'PATIENT_ALREADY_ADMITTED' });
    expect(repo.lockPatient).toHaveBeenCalledWith('pat-1', tx);
    expect(repo.findOpenAdmissionForPatient).toHaveBeenCalledWith(ctx.user.branchId, 'pat-1', tx);
    expect(vi.mocked(repo.lockPatient).mock.invocationCallOrder[0]!).toBeLessThan(vi.mocked(repo.findOpenAdmissionForPatient).mock.invocationCallOrder[0]!);
    expect(repo.createAdmission).not.toHaveBeenCalled();
  });

  it('saves admission, running bill, bed and deposit in one transaction', async () => {
    vi.mocked(repo.findOpenAdmissionForPatient).mockResolvedValueOnce(null);

    const res = await ipdService.admit(ctx, admitInput);

    expect(res.data.admissionNumber).toBe('IPD-000001');
    expect(billingService.createVisitBill).toHaveBeenCalledWith(ctx, expect.objectContaining({ patientId: 'pat-1', serviceIds: [] }), tx);
    expect(repo.createAdmission).toHaveBeenCalledWith(expect.objectContaining({ billId: 'bill-1', bedId: 'bed-1' }), tx);
    expect(bedsService.assign).toHaveBeenCalledWith(ctx, expect.objectContaining({ bedId: 'bed-1', admissionId: 'adm-1' }), tx);
    expect(billingService.takeDeposit).toHaveBeenCalledWith(ctx, expect.objectContaining({ amountMinor: 200_000, mode: 'CASH' }), tx);
  });

  it('publishes IpdPatientAdmitted inside the admission transaction', async () => {
    vi.mocked(repo.findOpenAdmissionForPatient).mockResolvedValueOnce(null);

    await ipdService.admit(ctx, admitInput);

    expect(publish).toHaveBeenCalledWith(
      ctx,
      {
        name: 'IpdPatientAdmitted',
        admissionId: 'adm-1',
        patientId: 'pat-1',
        wardId: 'ward-1',
        bedId: 'bed-1',
        admittingDoctorId: 'doc-1',
        branchId: ctx.user.branchId,
        hospitalId: ctx.user.hospitalId,
      },
      tx,
    );
  });

  it('rolls back as a whole: a bed taken by another desk stops the deposit and fails the admission', async () => {
    vi.mocked(repo.findOpenAdmissionForPatient).mockResolvedValueOnce(null);
    vi.mocked(bedsService.assign).mockRejectedValueOnce(new Error('This bed is no longer free'));

    await expect(ipdService.admit(ctx, admitInput)).rejects.toThrow('no longer free');
    expect(billingService.takeDeposit).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
    // The admission row was written in the same transaction, so the failure undoes it.
    expect(repo.createAdmission).toHaveBeenCalledWith(expect.anything(), tx);
  });

  it('audits every read of an admission with the patient', async () => {
    await ipdService.getAdmission(ctx, 'adm-1');
    expect(auditService.record).toHaveBeenCalledWith(ctx, expect.objectContaining({ action: 'read', patientId: 'pat-1' }));
  });
});

describe('transfer', () => {
  it('moves the admission and the bed assignment in one transaction', async () => {
    vi.mocked(repo.moveBed).mockResolvedValueOnce(true);

    await ipdService.transferBed(ctx, 'adm-1', { toBedId: 'bed-2' });

    expect(repo.moveBed).toHaveBeenCalledWith(ctx.user.branchId, 'adm-1', 'bed-1', 'bed-2', ctx.user.id, tx);
    expect(bedsService.transfer).toHaveBeenCalledWith(ctx, expect.objectContaining({ fromBedId: 'bed-1', toBedId: 'bed-2' }), tx);
  });

  it('refuses when someone else moved the patient first', async () => {
    vi.mocked(repo.moveBed).mockResolvedValueOnce(false);

    await expect(ipdService.transferBed(ctx, 'adm-1', { toBedId: 'bed-2' })).rejects.toThrow(/moved or discharged/);
    expect(bedsService.transfer).not.toHaveBeenCalled();
  });

  it('refuses a discharged patient', async () => {
    vi.mocked(repo.findAdmissionById).mockResolvedValueOnce(admission({ status: 'DISCHARGED' }));
    await expect(ipdService.transferBed(ctx, 'adm-1', { toBedId: 'bed-2' })).rejects.toMatchObject({ code: 'ADMISSION_NOT_ACTIVE' });
  });
});

describe('notes', () => {
  const note = { id: 'note-1', admissionId: 'adm-1', kind: 'PROGRESS', note: 'Stable', authorId: 'u', authorName: 'N', isEnteredInError: false, errorReason: null, createdAt: new Date() } as any;

  it('marks a note entered in error with the reason, never editing its text', async () => {
    vi.mocked(repo.findNoteById).mockResolvedValueOnce(note);
    vi.mocked(repo.markNoteInError).mockResolvedValueOnce(true);

    const res = await ipdService.markNoteError(ctx, 'adm-1', 'note-1', { reason: 'Wrong patient' });

    expect(res.data).toMatchObject({ isEnteredInError: true, errorReason: 'Wrong patient', note: 'Stable' });
    expect(repo.markNoteInError).toHaveBeenCalledWith('note-1', 'Wrong patient', ctx.user.id, tx);
    expect(auditService.record).toHaveBeenCalledWith(ctx, expect.objectContaining({ entity: 'ipd_note', patientId: 'pat-1' }), tx);
  });

  it('refuses to mark a note twice, even when two people try at once', async () => {
    vi.mocked(repo.findNoteById).mockResolvedValueOnce({ ...note, isEnteredInError: true });
    await expect(ipdService.markNoteError(ctx, 'adm-1', 'note-1', { reason: 'x' })).rejects.toMatchObject({ code: 'ALREADY_MARKED_ERROR' });

    vi.mocked(repo.findNoteById).mockResolvedValueOnce(note);
    vi.mocked(repo.markNoteInError).mockResolvedValueOnce(false);
    await expect(ipdService.markNoteError(ctx, 'adm-1', 'note-1', { reason: 'x' })).rejects.toMatchObject({ code: 'ALREADY_MARKED_ERROR' });
  });

  it('refuses a note of another admission', async () => {
    vi.mocked(repo.findNoteById).mockResolvedValueOnce({ ...note, admissionId: 'adm-2' });
    await expect(ipdService.markNoteError(ctx, 'adm-1', 'note-1', { reason: 'x' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('audits reading the notes', async () => {
    vi.mocked(repo.listNotes).mockResolvedValueOnce([]);
    await ipdService.listNotes(ctx, 'adm-1');
    expect(auditService.record).toHaveBeenCalledWith(ctx, expect.objectContaining({ action: 'read', patientId: 'pat-1' }), expect.anything());
  });
});

describe('medication chart', () => {
  const order = { id: 'ord-1', admissionId: 'adm-1', medicine: 'Paracetamol', isStopped: false, orderedBy: 'doc-1', doses: [] } as any;
  const dueTime = new Date('2026-11-02T08:00:00Z');
  const doseRow = (over: Record<string, unknown> = {}) =>
    ({ id: 'dose-1', orderId: 'ord-1', admissionId: 'adm-1', dueTime, status: 'GIVEN', givenAt: new Date(), givenBy: ctx.user.id, givenByName: ctx.user.name, notes: null, isEnteredInError: false, errorReason: null, ...over }) as any;

  it('refuses an order the patient is allergic to', async () => {
    vi.mocked(patientsService.allergies).mockResolvedValueOnce(['Penicillin']);
    await expect(ipdService.orderMedication(ctx, 'adm-1', { medicine: 'Penicillin V', dose: '500 mg', frequency: 'TDS', startDate: '2026-11-02' })).rejects.toMatchObject({ code: 'ALLERGY_ALERT' });
    expect(repo.createMedicationOrder).not.toHaveBeenCalled();
  });

  it('orders a medicine without inventing a dose record', async () => {
    vi.mocked(patientsService.allergies).mockResolvedValueOnce(['Sulfa']);
    vi.mocked(repo.createMedicationOrder).mockResolvedValueOnce({ ...order, dose: '500 mg', route: 'Oral', frequency: 'TDS', startDate: new Date('2026-11-02'), stopDate: null, createdAt: new Date() });

    const res = await ipdService.orderMedication(ctx, 'adm-1', { medicine: 'Paracetamol', dose: '500 mg', frequency: 'TDS', startDate: '2026-11-02' });

    expect(res.data.doses).toEqual([]);
    expect(repo.createMedicationDose).not.toHaveBeenCalled();
  });

  it('records a given dose with who gave it and when', async () => {
    vi.mocked(repo.findMedicationOrderById).mockResolvedValueOnce(order);
    vi.mocked(repo.findLiveDose).mockResolvedValueOnce(null);
    vi.mocked(repo.createMedicationDose).mockResolvedValueOnce(doseRow());

    const res = await ipdService.recordMedicationDose(ctx, 'adm-1', 'ord-1', { dueTime, status: 'GIVEN' });

    expect(res.data.status).toBe('GIVEN');
    expect(repo.lockOrder).toHaveBeenCalledWith('ord-1', tx);
    expect(repo.createMedicationDose).toHaveBeenCalledWith(expect.objectContaining({ givenBy: ctx.user.id, givenAt: expect.any(Date) }), tx);
  });

  it('needs a reason for a held or missed dose', async () => {
    vi.mocked(repo.findMedicationOrderById).mockResolvedValueOnce(order);
    await expect(ipdService.recordMedicationDose(ctx, 'adm-1', 'ord-1', { dueTime, status: 'HELD' })).rejects.toMatchObject({ code: 'DOSE_REASON_REQUIRED' });
  });

  it('refuses to chart the same dose twice', async () => {
    vi.mocked(repo.findMedicationOrderById).mockResolvedValueOnce(order);
    vi.mocked(repo.findLiveDose).mockResolvedValueOnce(doseRow());
    await expect(ipdService.recordMedicationDose(ctx, 'adm-1', 'ord-1', { dueTime, status: 'GIVEN' })).rejects.toMatchObject({ code: 'DOSE_ALREADY_RECORDED' });
    expect(repo.createMedicationDose).not.toHaveBeenCalled();
  });

  it('refuses doses on a stopped order or after discharge', async () => {
    vi.mocked(repo.findMedicationOrderById).mockResolvedValueOnce({ ...order, isStopped: true });
    await expect(ipdService.recordMedicationDose(ctx, 'adm-1', 'ord-1', { dueTime, status: 'GIVEN' })).rejects.toMatchObject({ code: 'ORDER_STOPPED' });

    vi.mocked(repo.findAdmissionById).mockResolvedValueOnce(admission({ status: 'DISCHARGED' }));
    await expect(ipdService.recordMedicationDose(ctx, 'adm-1', 'ord-1', { dueTime, status: 'GIVEN' })).rejects.toMatchObject({ code: 'ADMISSION_NOT_ACTIVE' });
  });

  it('marks a dose record entered in error with a reason, once', async () => {
    vi.mocked(repo.findMedicationDoseById).mockResolvedValueOnce(doseRow());
    vi.mocked(repo.markDoseInError).mockResolvedValueOnce(true);

    const res = await ipdService.markDoseError(ctx, 'adm-1', 'ord-1', 'dose-1', { reason: 'Charted on the wrong order' });
    expect(res.data).toMatchObject({ isEnteredInError: true, errorReason: 'Charted on the wrong order', status: 'GIVEN' });
    expect(auditService.record).toHaveBeenCalledWith(ctx, expect.objectContaining({ entity: 'ipd_medication_dose', patientId: 'pat-1' }), tx);

    vi.mocked(repo.findMedicationDoseById).mockResolvedValueOnce(doseRow({ isEnteredInError: true }));
    await expect(ipdService.markDoseError(ctx, 'adm-1', 'ord-1', 'dose-1', { reason: 'x' })).rejects.toMatchObject({ code: 'ALREADY_MARKED_ERROR' });
  });
});

describe('running bill', () => {
  it('shows tests and medicines on the bill, room charges so far and the real deposit', async () => {
    vi.mocked(billingService.runningBill).mockResolvedValueOnce(
      bill({
        status: 'DRAFT',
        billNumber: null,
        paidMinor: 0,
        dueMinor: 0,
        depositAppliedMinor: 0,
        items: [
          { id: 'i1', code: 'CBC', name: 'Complete blood count', category: 'LAB', quantity: 1, unitPriceMinor: 50_000, taxMinor: 0, totalMinor: 50_000 },
          { id: 'i2', code: 'ROOM-GENERAL', name: 'old room line', category: 'ROOM', quantity: 1, unitPriceMinor: 1, taxMinor: 0, totalMinor: 1 },
        ],
      }),
    );
    vi.mocked(billingService.depositBalance).mockResolvedValueOnce(300_000);

    const { data } = await ipdService.getRunningBill(ctx, 'adm-1');

    expect(data.items.map((i) => i.code)).toEqual(['CBC']);
    expect(data.itemsTotalMinor).toBe(50_000);
    expect(data.roomChargesTotalMinor).toBe(400_000);
    expect(data.estimatedTotalMinor).toBe(450_000);
    expect(data.depositBalanceMinor).toBe(300_000);
    expect(data.depositAppliedMinor).toBe(300_000);
    expect(data.balanceDueMinor).toBe(150_000);
    expect(auditService.record).toHaveBeenCalledWith(ctx, expect.objectContaining({ action: 'read', patientId: 'pat-1' }), expect.anything());
  });
});

describe('discharge', () => {
  it('needs the signed discharge summary', async () => {
    vi.mocked(repo.findAdmissionById).mockResolvedValue(admission({ dischargeSummary: null }));
    await expect(ipdService.discharge(ctx, 'adm-1', { version: 3 })).rejects.toMatchObject({ code: 'DISCHARGE_SUMMARY_REQUIRED' });
    expect(bedsService.release).not.toHaveBeenCalled();
  });

  it('refuses a stale version, so two clicks cannot discharge twice', async () => {
    vi.mocked(repo.claimOpenAdmission).mockResolvedValueOnce(false);
    await expect(ipdService.discharge(ctx, 'adm-1', { version: 2 })).rejects.toMatchObject({ code: 'STALE_RECORD' });

    vi.mocked(repo.claimOpenAdmission).mockResolvedValueOnce(false);
    vi.mocked(repo.findAdmissionById).mockResolvedValueOnce(admission({ status: 'DISCHARGED' }));
    await expect(ipdService.discharge(ctx, 'adm-1', { version: 3 })).rejects.toMatchObject({ code: 'ALREADY_DISCHARGED' });
    expect(bedsService.release).not.toHaveBeenCalled();
  });

  it('finalises the bill with room charges and applies the deposit', async () => {
    vi.mocked(billingService.runningBill)
      .mockResolvedValueOnce(bill({ status: 'DRAFT', billNumber: null }))
      .mockResolvedValueOnce(bill());
    vi.mocked(billingService.finaliseRunningBill).mockResolvedValueOnce(bill({ paidMinor: 300_000, dueMinor: 200_000, depositAppliedMinor: 0 }));
    vi.mocked(billingService.applyDeposit).mockResolvedValueOnce(200_000);

    await ipdService.discharge(ctx, 'adm-1', { version: 3 });

    expect(bedsService.chargeableDays).toHaveBeenCalledWith(ctx, 'adm-1', expect.any(Date), tx);
    expect(billingService.finaliseRunningBill).toHaveBeenCalledWith(
      ctx,
      'bill-1',
      [expect.objectContaining({ code: 'ROOM-GENERAL', quantity: 4, unitPriceMinor: 100_000 })],
      tx,
    );
    expect(billingService.applyDeposit).toHaveBeenCalledWith(ctx, 'bill-1', tx);
    expect(bedsService.release).toHaveBeenCalledWith(ctx, expect.objectContaining({ bedId: 'bed-1', admissionId: 'adm-1' }), tx);
    expect(repo.updateAdmission).toHaveBeenCalledWith('adm-1', expect.objectContaining({ status: 'DISCHARGED', dischargeReason: null }), tx);
  });

  it('refuses an unpaid balance without a reason, and keeps the bed', async () => {
    vi.mocked(billingService.runningBill).mockResolvedValue(bill({ paidMinor: 100_000, dueMinor: 400_000 }));
    vi.mocked(billingService.applyDeposit).mockResolvedValueOnce(0);

    await expect(ipdService.discharge(ctx, 'adm-1', { version: 3 })).rejects.toMatchObject({ code: 'UNPAID_BALANCE', details: expect.objectContaining({ dueMinor: 400_000 }) });
    expect(bedsService.release).not.toHaveBeenCalled();
    expect(repo.updateAdmission).not.toHaveBeenCalled();
  });

  it('clears an unpaid balance with a recorded reason, audited, and releases the bed', async () => {
    vi.mocked(billingService.runningBill).mockResolvedValue(bill({ paidMinor: 100_000, dueMinor: 400_000 }));
    vi.mocked(billingService.applyDeposit).mockResolvedValueOnce(0);

    await ipdService.discharge(ctx, 'adm-1', { version: 3, unpaidReason: 'Insurance claim pending' });

    expect(bedsService.release).toHaveBeenCalledWith(ctx, expect.objectContaining({ bedId: 'bed-1' }), tx);
    expect(repo.updateAdmission).toHaveBeenCalledWith('adm-1', expect.objectContaining({ status: 'DISCHARGED', dischargeReason: 'Insurance claim pending' }), tx);
    expect(auditService.record).toHaveBeenCalledWith(ctx, expect.objectContaining({ summary: expect.stringContaining('Insurance claim pending') }), tx);
  });

  it('uses a deposit taken after the bill was finalised', async () => {
    vi.mocked(billingService.runningBill)
      .mockResolvedValueOnce(bill({ paidMinor: 300_000, dueMinor: 200_000 }))
      .mockResolvedValueOnce(bill());
    vi.mocked(billingService.applyDeposit).mockResolvedValueOnce(200_000);

    await ipdService.discharge(ctx, 'adm-1', { version: 3 });

    expect(billingService.finaliseRunningBill).not.toHaveBeenCalled();
    expect(bedsService.release).toHaveBeenCalled();
  });

  it('does not change the summary after discharge', async () => {
    vi.mocked(repo.findAdmissionById).mockResolvedValueOnce(admission({ status: 'DISCHARGED' }));
    await expect(
      ipdService.saveDischargeSummary(ctx, 'adm-1', { finalDiagnosis: 'x', treatmentGiven: 'y', conditionAtDischarge: 'z' }),
    ).rejects.toMatchObject({ code: 'ADMISSION_NOT_ACTIVE' });
  });
});
