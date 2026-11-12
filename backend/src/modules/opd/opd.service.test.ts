import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() } }));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map()) } }));
vi.mock('../patients/index.ts', () => ({
  patientsService: {
    brief: vi.fn(async (_ctx: unknown, id: string) => ({ id, mrn: 'MRN-1', fullName: 'Asha Rao', gender: 'FEMALE', dateOfBirth: '1984-03-14' })),
    briefs: vi.fn(async () => new Map([['patient-1', { id: 'patient-1', mrn: 'MRN-1', fullName: 'Asha Rao' }]])),
  },
}));
vi.mock('../staff/index.ts', () => ({
  staffService: {
    names: vi.fn(async () => new Map([['doc-1', 'Dr Meera Iyer']])),
    prescriber: vi.fn(async () => ({ fullName: 'Dr Meera Iyer', qualifications: 'MBBS', specialty: null, registrationNumber: 'MH-1' })),
    consultationFee: vi.fn(async () => 50000),
  },
}));
vi.mock('../settings/index.ts', () => ({
  settingsService: { nextId: vi.fn(async () => 'OPD-000001'), pricedServices: vi.fn(), getHospitalSummary: vi.fn(async () => ({ timezone: 'Asia/Kolkata' })) },
}));
vi.mock('../appointments/index.ts', () => ({
  appointmentsService: { beginConsultation: vi.fn(async () => ({ patientId: 'patient-1', doctorId: 'doc-1', visitType: 'NEW' })), finishConsultation: vi.fn() },
}));
vi.mock('../billing/index.ts', () => ({ billingService: { createVisitBill: vi.fn(async () => 'bill-1') } }));
vi.mock('../../common/events.ts', () => ({ publish: vi.fn() }));
vi.mock('./opd.repository.ts', () => ({
  opdRepository: {
    lockAppointment: vi.fn(),
    findByAppointment: vi.fn(async () => null),
    find: vi.fn(),
    findByBill: vi.fn(async () => null),
    create: vi.fn(async (data: Record<string, unknown>) => visit(data)),
    update: vi.fn(async (_id: string, data: Record<string, unknown>) => visit(data)),
    replaceMedicines: vi.fn(),
    replaceOrders: vi.fn(),
    list: vi.fn(),
  },
}));

const { opdService } = await import('./opd.service.ts');
const { opdRepository: repo } = await import('./opd.repository.ts');
const { appointmentsService } = await import('../appointments/index.ts');
const { billingService } = await import('../billing/index.ts');
const { settingsService } = await import('../settings/index.ts');
const { staffService } = await import('../staff/index.ts');
const { auditService } = await import('../../audit/index.ts');
const { publish } = await import('../../common/events.ts');

const doctor = makeCtx(['opd.consult', 'opd.read']);
const desk = makeCtx(['opd.visits.bill']);

function visit(overrides: Record<string, unknown> = {}) {
  return {
    id: 'visit-1',
    visitNumber: 'OPD-000001',
    appointmentId: 'appt-1',
    patientId: 'patient-1',
    doctorId: 'doc-1',
    visitType: 'NEW',
    status: 'IN_PROGRESS',
    complaints: 'Fever',
    examination: null,
    diagnosis: 'Viral fever',
    advice: null,
    followUpDate: null,
    admissionAdvised: false,
    admissionReason: null,
    billId: null,
    startedAt: new Date(),
    completedAt: null,
    completedBy: null,
    version: 2,
    medicines: [],
    orders: [],
    _count: { orders: 0 },
    ...overrides,
  };
}
const found = (overrides: Record<string, unknown> = {}) => vi.mocked(repo.find).mockResolvedValueOnce(visit(overrides) as never);
const finished = { status: 'COMPLETED' };

beforeEach(() => vi.clearAllMocks());

describe('starting a visit', () => {
  it('moves the appointment on, numbers the visit and audits it, under a lock', async () => {
    const result = await opdService.start(doctor, 'appt-1');
    expect(repo.lockAppointment).toHaveBeenCalledWith('appt-1', expect.anything());
    expect(appointmentsService.beginConsultation).toHaveBeenCalledWith(doctor, 'appt-1', expect.anything());
    expect(result).toMatchObject({ visitNumber: 'OPD-000001', doctorDetails: { registrationNumber: 'MH-1' } });
    expect(auditService.record).toHaveBeenCalledWith(doctor, expect.objectContaining({ action: 'create', patientId: 'patient-1' }), expect.anything());
  });

  it('returns the existing visit when started twice', async () => {
    vi.mocked(repo.findByAppointment).mockResolvedValueOnce(visit() as never);
    await opdService.start(doctor, 'appt-1');
    expect(repo.create).not.toHaveBeenCalled();
    expect(settingsService.nextId).not.toHaveBeenCalled();
  });
});

describe('saving', () => {
  it('replaces the prescription and keeps notes out of the audit log', async () => {
    found();
    const medicine = { medicine: 'Paracetamol', dose: '500 mg', frequency: '1-0-1', duration: '5 days', instructions: null };
    await opdService.save(doctor, 'visit-1', { complaints: 'Very private detail', medicines: [medicine], version: 2 });
    expect(repo.replaceMedicines).toHaveBeenCalledWith('visit-1', [expect.objectContaining({ medicine: 'Paracetamol', position: 0 })], expect.anything());
    expect(repo.replaceOrders).not.toHaveBeenCalled();
    expect(JSON.stringify(vi.mocked(auditService.record).mock.calls[0]![1])).not.toContain('Very private detail');
  });

  it('refuses a finished visit and a stale version', async () => {
    found(finished);
    await expect(opdService.save(doctor, 'visit-1', { version: 2 })).rejects.toMatchObject({ code: 'VISIT_COMPLETED' });
    found();
    await expect(opdService.save(doctor, 'visit-1', { version: 1 })).rejects.toMatchObject({ code: 'STALE_RECORD' });
  });

  it('orders only active lab and imaging services, once each', async () => {
    const services = new Map([
      ['xray', { id: 'xray', code: 'X', name: 'X-ray', category: 'IMAGING', isActive: true }],
      ['room', { id: 'room', code: 'R', name: 'Room', category: 'ROOM', isActive: true }],
    ]);
    vi.mocked(settingsService.pricedServices).mockResolvedValue(services as never);
    found();
    await opdService.save(doctor, 'visit-1', { orders: [{ serviceId: 'xray', note: null }], version: 2 });
    expect(repo.replaceOrders).toHaveBeenCalledWith('visit-1', [expect.objectContaining({ serviceId: 'xray', name: 'X-ray' })], expect.anything());
    found();
    await expect(opdService.save(doctor, 'visit-1', { orders: [{ serviceId: 'room', note: null }], version: 2 })).rejects.toMatchObject({ code: 'INVALID_ORDER' });
    found();
    await expect(opdService.save(doctor, 'visit-1', { orders: [{ serviceId: 'xray', note: null }, { serviceId: 'xray', note: null }], version: 2 })).rejects.toMatchObject({ code: 'INVALID_ORDER' });
  });
});

describe('finishing', () => {
  it('locks the visit and completes the appointment', async () => {
    found();
    await opdService.complete(doctor, 'visit-1', { version: 2 });
    expect(repo.update).toHaveBeenCalledWith('visit-1', expect.objectContaining({ status: 'COMPLETED', completedBy: doctor.user.id }), expect.anything(), 2);
    expect(appointmentsService.finishConsultation).toHaveBeenCalledWith(doctor, 'appt-1', expect.anything());
  });

  it('publishes OpdVisitCompleted with the ordered service ids, not the opd_order row ids', async () => {
    found({
      orders: [
        { id: 'opd-order-1', serviceId: 'svc-cbc', code: 'CBC', name: 'CBC', category: 'LAB_TEST' },
        { id: 'opd-order-2', serviceId: 'svc-xray', code: 'XR', name: 'X-ray', category: 'IMAGING' },
      ],
    });
    await opdService.complete(doctor, 'visit-1', { version: 2 });
    expect(publish).toHaveBeenCalledWith(
      doctor,
      expect.objectContaining({ name: 'OpdVisitCompleted', visitId: 'visit-1', patientId: 'patient-1', doctorId: 'doc-1', serviceIds: ['svc-cbc', 'svc-xray'] }),
      expect.anything(),
    );
  });

  it('needs a diagnosis, and a reason for advising admission', async () => {
    found({ diagnosis: null });
    await expect(opdService.complete(doctor, 'visit-1', { version: 2 })).rejects.toMatchObject({ code: 'DIAGNOSIS_REQUIRED' });
    found({ admissionAdvised: true });
    await expect(opdService.complete(doctor, 'visit-1', { version: 2 })).rejects.toMatchObject({ code: 'ADMISSION_REASON_REQUIRED' });
    expect(appointmentsService.finishConsultation).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
  });
});

describe('billing a visit', () => {
  it('bills the fee and the tests as a draft, and remembers the bill', async () => {
    found({ ...finished, orders: [{ serviceId: 'xray' }] });
    expect(await opdService.makeBill(desk, 'visit-1', { version: 2 })).toEqual({ billId: 'bill-1' });
    expect(billingService.createVisitBill).toHaveBeenCalledWith(desk, expect.objectContaining({ fee: { name: 'Consultation: Dr Meera Iyer', priceMinor: 50000 }, serviceIds: ['xray'] }), expect.anything());
    expect(repo.update).toHaveBeenCalledWith('visit-1', expect.objectContaining({ billId: 'bill-1' }), expect.anything(), 2);
  });

  it('refuses an unfinished visit, a second bill, and nothing to charge', async () => {
    found();
    await expect(opdService.makeBill(desk, 'visit-1', { version: 2 })).rejects.toMatchObject({ code: 'VISIT_NOT_COMPLETED' });
    found({ ...finished, billId: 'bill-9' });
    await expect(opdService.makeBill(desk, 'visit-1', { version: 2 })).rejects.toMatchObject({ code: 'ALREADY_BILLED' });
    found(finished);
    vi.mocked(staffService.consultationFee).mockResolvedValueOnce(null);
    await expect(opdService.makeBill(desk, 'visit-1', { version: 2 })).rejects.toMatchObject({ code: 'NOTHING_TO_BILL' });
  });
  it('frees the visit when its bill is cancelled, so it can be billed again', async () => {
    vi.mocked(repo.findByBill).mockResolvedValueOnce({ id: 'visit-1', visitNumber: 'OPD-000001', patientId: 'patient-1' });
    await opdService.releaseBill(desk, 'bill-1', {} as never);
    expect(repo.update).toHaveBeenCalledWith('visit-1', expect.objectContaining({ billId: null }), expect.anything());
    expect(auditService.record).toHaveBeenCalledWith(desk, expect.objectContaining({ entityId: 'visit-1', patientId: 'patient-1' }), expect.anything());
  });
});
