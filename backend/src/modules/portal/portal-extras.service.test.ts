import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn(), recordMany: vi.fn() } }));
vi.mock('../settings/index.ts', () => ({
  settingsService: { getHospitalSummary: vi.fn(async () => ({ name: 'City Hospital', timezone: 'Asia/Kolkata', currency: 'INR' })), listDepartments: vi.fn() },
}));
vi.mock('../patients/index.ts', () => ({
  patientsService: {
    briefs: vi.fn(async () => new Map([['patient-1', { id: 'patient-1', mrn: 'MRN-1', fullName: 'Asha Rao' }]])),
    search: vi.fn(async () => ({ data: [{ id: 'patient-2', mrn: 'MRN-2', fullName: 'Ravi Rao', dateOfBirth: '2015-06-01' }], meta: {} })),
  },
}));
vi.mock('../appointments/index.ts', () => ({
  appointmentsService: { book: vi.fn(), get: vi.fn(), changeStatus: vi.fn(), list: vi.fn(), doctors: vi.fn(), slots: vi.fn() },
}));
vi.mock('../lab/index.ts', () => ({ labService: { listOrders: vi.fn(), getOrder: vi.fn() } }));
vi.mock('../opd/index.ts', () => ({ opdService: { list: vi.fn(), get: vi.fn() } }));
vi.mock('../ipd/index.ts', () => ({ ipdService: { listAdmissions: vi.fn(), getAdmission: vi.fn() } }));
vi.mock('./portal.service.ts', () => ({
  patientActor: () => ({ id: null, name: 'Patient (shared link)', hospitalId: 'h', branchId: 'b' }),
  portalSession: vi.fn(async () => ({ link: { id: 'link-1', patientId: 'patient-1', hospitalId: 'h', branchId: 'b' }, ctx: makeCtx([]) })),
}));
vi.mock('./portal.repository.ts', () => ({
  portalExtrasRepository: {
    findFamily: vi.fn(async () => null),
    findFamilyById: vi.fn(),
    createFamily: vi.fn(async (data: Record<string, unknown>) => ({ id: 'fam-1', status: 'REQUESTED', requestedAt: new Date(), version: 1, ...data })),
    updateFamily: vi.fn(async (_id: string, data: Record<string, unknown>) => family(data)),
    familyFor: vi.fn(async () => []),
    listFamily: vi.fn(),
    createFeedback: vi.fn(async (data: Record<string, unknown>) => ({ id: 'fb-1', createdAt: new Date(), ...data })),
    listFeedback: vi.fn(async () => ({ rows: [], total: 0 })),
  },
}));

const { portalExtrasService: s } = await import('./portal-extras.service.ts');
const { portalExtrasRepository: repo } = await import('./portal.repository.ts');
const { appointmentsService } = await import('../appointments/index.ts');
const { labService } = await import('../lab/index.ts');
const { auditService } = await import('../../audit/index.ts');

const visitor = { requestId: 'r', ip: '1', userAgent: 'phone', user: null, sessionId: null };
const desk = makeCtx(['portal.links.approve']);

function family(overrides: Record<string, unknown> = {}) {
  return { id: 'fam-1', branchId: 'b', accountPatientId: 'patient-1', memberPatientId: 'patient-2', relation: 'Son', status: 'REQUESTED', requestedAt: new Date(), decidedAt: null, decisionNote: null, version: 1, ...overrides };
}

const appointment = (overrides: Record<string, unknown> = {}) => ({
  id: 'appt-1',
  patient: { id: 'patient-1' },
  doctor: { name: 'Dr Meera' },
  date: '2026-12-20',
  time: '09:00',
  status: 'BOOKED',
  tokenNumber: 1,
  startAt: new Date(Date.now() + 2 * 86_400_000),
  version: 3,
  ...overrides,
});

beforeEach(() => vi.clearAllMocks());

describe('whose records', () => {
  it('refuses another patient unless the front desk approved the family link', async () => {
    await expect(s.labReports(visitor, 'tok', 'patient-9')).rejects.toMatchObject({ status: 403, code: 'NOT_YOUR_RECORD' });
    vi.mocked(repo.findFamily).mockResolvedValueOnce(family({ status: 'REQUESTED' }) as never);
    await expect(s.labReports(visitor, 'tok', 'patient-2')).rejects.toMatchObject({ status: 403 });
    expect(labService.listOrders).not.toHaveBeenCalled();
  });

  it('shows only verified lab reports of an approved family member, audited with their patientId', async () => {
    vi.mocked(repo.findFamily).mockResolvedValueOnce(family({ status: 'APPROVED' }) as never);
    vi.mocked(labService.listOrders).mockResolvedValueOnce({ data: [], meta: { page: 1, pageSize: 50, total: 0 } } as never);
    await s.labReports(visitor, 'tok', 'patient-2');
    expect(labService.listOrders).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ patientId: 'patient-2', status: 'VERIFIED' }));
    expect(auditService.record).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: 'read', patientId: 'patient-2' }));
  });

  it('hides a lab report that is not verified or not theirs', async () => {
    vi.mocked(labService.getOrder).mockResolvedValueOnce({ patientId: 'patient-1', status: 'RESULT_ENTERED', items: [] } as never);
    await expect(s.labReport(visitor, 'tok', 'order-1')).rejects.toMatchObject({ status: 404 });
    vi.mocked(labService.getOrder).mockResolvedValueOnce({ patientId: 'patient-7', status: 'VERIFIED', items: [] } as never);
    await expect(s.labReport(visitor, 'tok', 'order-1')).rejects.toMatchObject({ status: 404 });
  });
});

describe('online booking', () => {
  it('books through the appointments service as an online, scheduled visit', async () => {
    vi.mocked(appointmentsService.book).mockResolvedValueOnce(appointment() as never);
    await s.book(visitor, 'tok', { doctorId: 'doc-1', date: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10), time: '09:00', reason: null });
    expect(appointmentsService.book).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ patientId: 'patient-1', kind: 'SCHEDULED', channel: 'ONLINE' }));
  });

  it('refuses a day too far ahead', async () => {
    await expect(s.book(visitor, 'tok', { doctorId: 'doc-1', date: '2099-01-01', time: '09:00', reason: null })).rejects.toMatchObject({ code: 'TOO_FAR_AHEAD' });
  });

  it('cancels a future booking of their own, but not after the cut-off or for someone else', async () => {
    vi.mocked(appointmentsService.get).mockResolvedValueOnce(appointment() as never);
    vi.mocked(appointmentsService.changeStatus).mockResolvedValueOnce(appointment({ status: 'CANCELLED' }) as never);
    await s.cancelBooking(visitor, 'tok', 'appt-1', { reason: 'Feeling better' });
    expect(appointmentsService.changeStatus).toHaveBeenCalledWith(expect.anything(), 'appt-1', expect.objectContaining({ status: 'CANCELLED', version: 3 }));

    vi.mocked(appointmentsService.get).mockResolvedValueOnce(appointment({ startAt: new Date(Date.now() + 3_600_000) }) as never);
    await expect(s.cancelBooking(visitor, 'tok', 'appt-1', { reason: 'Late' })).rejects.toMatchObject({ code: 'TOO_LATE_TO_CANCEL' });
    vi.mocked(appointmentsService.get).mockResolvedValueOnce(appointment({ patient: { id: 'patient-9' } }) as never);
    await expect(s.cancelBooking(visitor, 'tok', 'appt-1', { reason: 'Not mine' })).rejects.toMatchObject({ status: 404 });
  });
});

describe('feedback', () => {
  it('stores the rating for the patient and refuses a visit that is not theirs', async () => {
    await s.sendFeedback(visitor, 'tok', { kind: 'COMPLAINT', category: 'WAITING_TIME', rating: 2, comment: 'Long wait', appointmentId: null });
    expect(repo.createFeedback).toHaveBeenCalledWith(expect.objectContaining({ patientId: 'patient-1', accountPatientId: 'patient-1', rating: 2 }), expect.anything());

    vi.mocked(appointmentsService.get).mockResolvedValueOnce(appointment({ patient: { id: 'patient-9' } }) as never);
    await expect(s.sendFeedback(visitor, 'tok', { kind: 'FEEDBACK', category: 'DOCTOR', rating: 5, comment: null, appointmentId: 'appt-1' })).rejects.toMatchObject({ code: 'INVALID_VISIT' });
  });
});

describe('family links', () => {
  it('asks by MRN and date of birth, and waits for the front desk', async () => {
    const result = await s.requestFamily(visitor, 'tok', { mrn: 'mrn-2', dateOfBirth: '2015-06-01', relation: 'Son' });
    expect(result.status).toBe('REQUESTED');
    await expect(s.requestFamily(visitor, 'tok', { mrn: 'MRN-2', dateOfBirth: '2000-01-01', relation: 'Son' })).rejects.toMatchObject({ code: 'FAMILY_NOT_FOUND' });
  });

  it('approves a request once, on the version loaded', async () => {
    vi.mocked(repo.findFamilyById).mockResolvedValueOnce(family() as never);
    vi.mocked(repo.updateFamily).mockResolvedValueOnce(family({ status: 'APPROVED' }) as never);
    const result = await s.decideFamilyLink(desk, 'fam-1', 'APPROVED', { version: 1, note: null });
    expect(result.status).toBe('APPROVED');
    expect(auditService.record).toHaveBeenCalledWith(desk, expect.objectContaining({ patientId: 'patient-2' }), expect.anything());

    vi.mocked(repo.findFamilyById).mockResolvedValueOnce(family({ status: 'APPROVED', version: 2 }) as never);
    await expect(s.decideFamilyLink(desk, 'fam-1', 'APPROVED', { version: 2, note: null })).rejects.toMatchObject({ code: 'INVALID_STATUS_CHANGE' });
    vi.mocked(repo.findFamilyById).mockResolvedValueOnce(family() as never);
    await expect(s.decideFamilyLink(desk, 'fam-1', 'APPROVED', { version: 5, note: null })).rejects.toMatchObject({ status: 409 });
  });
});
