import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OpdVisitCompletedEvent } from '../../common/events.ts';
import { ADMIN_ID, makeCtx } from '../../test/context.ts';
import { mockDbModule, tx } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() } }));
vi.mock('../../config/env.ts', () => ({ env: { PACS_VIEWER_URL: 'https://pacs.example/viewer?study={accession}' } }));

const SERVICES = new Map([
  ['svc-xray', { id: 'svc-xray', code: 'XR-CHEST', name: 'X-ray chest PA view', category: 'IMAGING', isActive: true }],
  ['svc-usg', { id: 'svc-usg', code: 'USG-ABD', name: 'Ultrasound whole abdomen', category: 'IMAGING', isActive: true }],
  ['svc-cbc', { id: 'svc-cbc', code: 'CBC', name: 'Complete blood count', category: 'LAB_TEST', isActive: true }],
]);
vi.mock('../settings/index.ts', () => ({
  settingsService: {
    nextId: vi.fn(async () => 'RAD-2026-000001'),
    pricedServices: vi.fn(async (_ctx: unknown, ids: string[]) => new Map(ids.filter((id) => SERVICES.has(id)).map((id) => [id, SERVICES.get(id)!]))),
  },
}));
vi.mock('../patients/index.ts', () => ({
  patientsService: {
    brief: vi.fn(async (_ctx: unknown, id: string) => ({ id, mrn: 'MRN-2026-000001', fullName: 'Asha Rao', deceasedAt: null })),
    briefs: vi.fn(async () => new Map([['patient-1', { id: 'patient-1', mrn: 'MRN-2026-000001', fullName: 'Asha Rao' }]])),
    search: vi.fn(async () => ({ data: [{ id: 'patient-1' }], meta: { page: 1, pageSize: 50, total: 1 } })),
  },
}));
vi.mock('../staff/index.ts', () => ({ staffService: { names: vi.fn(async () => new Map([['doc-1', 'Dr Mehta']])) } }));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map([['rad-1', 'Dr Iyer']])) } }));
vi.mock('../billing/index.ts', () => ({ billingService: { createVisitBill: vi.fn(async () => 'bill-1') } }));
vi.mock('../ipd/index.ts', () => ({ ipdService: { openAdmissionId: vi.fn(async () => 'adm-1') } }));

const NOW = new Date('2026-12-06T06:00:00Z');

function order(overrides: Record<string, unknown> = {}) {
  return {
    id: 'order-1',
    hospitalId: 'h',
    branchId: 'b',
    accessionNumber: 'RAD-2026-000001',
    patientId: 'patient-1',
    source: 'WALK_IN',
    opdVisitId: null,
    admissionId: null,
    serviceId: 'svc-xray',
    studyName: 'X-ray chest PA view',
    modality: 'XRAY',
    bodyPart: null,
    priority: 'ROUTINE',
    clinicalNotes: null,
    orderingDoctorId: 'doc-1',
    status: 'ORDERED',
    scheduledAt: null,
    scheduledRoom: null,
    performedAt: null,
    performedBy: null,
    technicianNote: null,
    cancelledAt: null,
    cancelledBy: null,
    cancelReason: null,
    billId: null,
    version: 1,
    createdAt: NOW,
    updatedAt: NOW,
    createdBy: null,
    updatedBy: null,
    deletedAt: null,
    report: null,
    addenda: [],
    ...overrides,
  };
}

const draft = (overrides: Record<string, unknown> = {}) => ({
  id: 'rep-1',
  orderId: 'order-1',
  findings: 'Lungs clear.',
  impression: 'Normal study.',
  status: 'DRAFT',
  reportedBy: 'rad-1',
  reportedAt: NOW,
  verifiedBy: null,
  verifiedAt: null,
  version: 1,
  ...overrides,
});

vi.mock('./radiology.repository.ts', () => ({
  radiologyRepository: {
    create: vi.fn(async (data: Record<string, unknown>) => order(data)),
    find: vi.fn(async () => order()),
    update: vi.fn(async (_id: string, data: Record<string, unknown>) => order(data)),
    createReport: vi.fn(),
    updateReport: vi.fn(),
    createAddendum: vi.fn(),
    serviceIdsForVisit: vi.fn(async () => new Set<string>()),
    list: vi.fn(async () => ({ rows: [order({ status: 'PERFORMED' })], total: 1 })),
  },
}));

const { radiologyService, viewerUrlFor, guessModality } = await import('./radiology.service.ts');
const { createOrdersFromVisit } = await import('./events/opd-visit-completed.ts');
const { radiologyRepository: repo } = await import('./radiology.repository.ts');
const { billingService } = await import('../billing/index.ts');
const { ipdService } = await import('../ipd/index.ts');
const { settingsService } = await import('../settings/index.ts');
const { auditService } = await import('../../audit/index.ts');

const staff = makeCtx(['radiology.read', 'radiology.orders.create', 'radiology.reports.write', 'radiology.reports.verify']);
const ward = makeCtx(['radiology.read']);
const input = (overrides: Record<string, unknown> = {}) =>
  ({ patientId: 'patient-1', source: 'WALK_IN', serviceId: 'svc-xray', bodyPart: null, priority: 'ROUTINE', clinicalNotes: null, orderingDoctorId: 'doc-1', ...overrides }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe('PACS viewer link', () => {
  it('fills {accession}, appends ?accession=, or is null without a PACS', () => {
    expect(viewerUrlFor('RAD-1', 'https://pacs/v/{accession}')).toBe('https://pacs/v/RAD-1');
    expect(viewerUrlFor('RAD 1', 'https://pacs/v')).toBe('https://pacs/v?accession=RAD%201');
    expect(viewerUrlFor('RAD-1', 'https://pacs/v?x=1')).toBe('https://pacs/v?x=1&accession=RAD-1');
    expect(viewerUrlFor('RAD-1', null)).toBeNull();
  });

  it('is only given once images exist', async () => {
    const page = await radiologyService.listOrders(staff, { page: 1, pageSize: 25 } as never);
    expect(page.data[0]!.viewerUrl).toBe('https://pacs.example/viewer?study=RAD-2026-000001');
    const fresh = await radiologyService.getOrder(staff, 'order-1');
    expect(fresh.viewerUrl).toBeNull();
  });
});

describe('modality from the service', () => {
  it('reads it from the code or name', () => {
    expect(guessModality('XR-KNEE', 'X-ray knee')).toBe('XRAY');
    expect(guessModality('USG-OBS', 'Obstetric ultrasound')).toBe('USG');
    expect(guessModality('CT-BR', 'CT brain plain')).toBe('CT');
    expect(guessModality('MRI-LS', 'MRI lumbar spine')).toBe('MRI');
    expect(guessModality('ECHO', '2D Echocardiography')).toBe('OTHER');
  });
});

describe('ordering', () => {
  it('numbers a walk-in study with an accession number and opens a draft bill for it', async () => {
    const created = await radiologyService.createOrder(staff, input());
    expect(settingsService.nextId).toHaveBeenCalledWith(staff, 'radiology_accession', tx);
    expect(billingService.createVisitBill).toHaveBeenCalledWith(staff, expect.objectContaining({ serviceIds: ['svc-xray'], fee: null }), tx);
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ accessionNumber: 'RAD-2026-000001', modality: 'XRAY', studyName: 'X-ray chest PA view', billId: 'bill-1' }), tx);
    expect(auditService.record).toHaveBeenCalledWith(staff, expect.objectContaining({ action: 'create', patientId: 'patient-1' }), tx);
    expect(created.status).toBe('ORDERED');
  });

  it('links an inpatient study to the admission and makes no bill', async () => {
    await radiologyService.createOrder(staff, input({ source: 'IPD' }));
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ admissionId: 'adm-1', billId: null }), tx);
    expect(billingService.createVisitBill).not.toHaveBeenCalled();
    vi.mocked(ipdService.openAdmissionId).mockResolvedValueOnce(null as never);
    await expect(radiologyService.createOrder(staff, input({ source: 'IPD' }))).rejects.toMatchObject({ code: 'NOT_ADMITTED' });
  });

  it('refuses a service that is not imaging', async () => {
    await expect(radiologyService.createOrder(staff, input({ serviceId: 'svc-cbc' }))).rejects.toMatchObject({ code: 'NOT_IMAGING' });
  });
});

describe('from a finished OPD visit', () => {
  const event: OpdVisitCompletedEvent = { name: 'OpdVisitCompleted', visitId: 'visit-1', patientId: 'patient-1', doctorId: 'doc-1', branchId: 'b', hospitalId: 'h', serviceIds: ['svc-cbc', 'svc-xray', 'svc-usg'] };

  it('makes one order per imaging study, without a bill (the visit bill charges it)', async () => {
    const ids = await createOrdersFromVisit(staff, event, tx as never);
    expect(ids).toHaveLength(2);
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ source: 'OPD', opdVisitId: 'visit-1', serviceId: 'svc-usg', modality: 'USG' }), tx);
    expect(repo.create).not.toHaveBeenCalledWith(expect.objectContaining({ billId: expect.anything() }), tx);
    expect(billingService.createVisitBill).not.toHaveBeenCalled();
  });

  it('does not order a study twice when the event repeats', async () => {
    vi.mocked(repo.serviceIdsForVisit).mockResolvedValueOnce(new Set(['svc-xray', 'svc-usg']));
    expect(await createOrdersFromVisit(staff, event, tx as never)).toEqual([]);
    expect(repo.create).not.toHaveBeenCalled();
  });
});

describe('the worklist', () => {
  it('schedules, performs and cancels with the version, auditing each change', async () => {
    await radiologyService.schedule(staff, 'order-1', { version: 1, scheduledAt: '2026-12-06T09:30:00+05:30', room: 'X-ray 1' });
    expect(repo.update).toHaveBeenCalledWith('order-1', expect.objectContaining({ status: 'SCHEDULED', scheduledRoom: 'X-ray 1' }), 1, tx);
    vi.mocked(repo.find).mockResolvedValueOnce(order({ status: 'SCHEDULED' }) as never);
    await radiologyService.perform(staff, 'order-1', { version: 1, note: null });
    expect(repo.update).toHaveBeenCalledWith('order-1', expect.objectContaining({ status: 'PERFORMED', performedBy: ADMIN_ID, performedAt: NOW }), 1, tx);
    expect(auditService.record).toHaveBeenCalledWith(staff, expect.objectContaining({ action: 'update', patientId: 'patient-1' }), tx);
  });

  it('refuses cancelling a performed study, and a stale version', async () => {
    vi.mocked(repo.find).mockResolvedValueOnce(order({ status: 'PERFORMED' }) as never);
    await expect(radiologyService.cancel(staff, 'order-1', { version: 1, reason: 'Patient left' })).rejects.toMatchObject({ code: 'INVALID_STATUS_CHANGE' });
    await expect(radiologyService.perform(staff, 'order-1', { version: 7, note: null })).rejects.toMatchObject({ status: 409 });
  });

  it('audits a patient list read', async () => {
    await radiologyService.listOrders(staff, { page: 1, pageSize: 25, patientId: 'patient-1' } as never);
    expect(auditService.record).toHaveBeenCalledWith(staff, expect.objectContaining({ action: 'read', patientId: 'patient-1' }));
  });
});

describe('reporting', () => {
  it('writes a draft report on a performed study', async () => {
    vi.mocked(repo.find).mockResolvedValueOnce(order({ status: 'PERFORMED' }) as never);
    await radiologyService.saveReport(staff, 'order-1', { version: 1, findings: 'Lungs clear.', impression: 'Normal.' });
    expect(repo.createReport).toHaveBeenCalledWith(expect.objectContaining({ orderId: 'order-1', status: 'DRAFT', reportedBy: ADMIN_ID }), tx);
    expect(repo.update).toHaveBeenCalledWith('order-1', expect.objectContaining({ status: 'REPORTED' }), 1, tx);
  });

  it('refuses a report before the study is performed, and editing a released one', async () => {
    await expect(radiologyService.saveReport(staff, 'order-1', { version: 1, findings: 'x', impression: 'y' })).rejects.toMatchObject({ code: 'INVALID_STATUS_CHANGE' });
    vi.mocked(repo.find).mockResolvedValueOnce(order({ status: 'VERIFIED', report: draft({ status: 'FINAL' }) }) as never);
    await expect(radiologyService.saveReport(staff, 'order-1', { version: 1, findings: 'x', impression: 'y' })).rejects.toMatchObject({ code: 'REPORT_RELEASED' });
  });

  it('is verified by a second radiologist, never the one who wrote it', async () => {
    vi.mocked(repo.find).mockResolvedValueOnce(order({ status: 'REPORTED', report: draft() }) as never);
    await radiologyService.verify(staff, 'order-1', 1);
    expect(repo.updateReport).toHaveBeenCalledWith('order-1', expect.objectContaining({ status: 'FINAL', verifiedBy: ADMIN_ID, verifiedAt: NOW }), tx);
    vi.mocked(repo.find).mockResolvedValueOnce(order({ status: 'REPORTED', report: draft({ reportedBy: ADMIN_ID }) }) as never);
    await expect(radiologyService.verify(staff, 'order-1', 1)).rejects.toMatchObject({ code: 'SAME_PERSON_VERIFY' });
  });

  it('corrects a released report with an addendum, not an edit', async () => {
    vi.mocked(repo.find).mockResolvedValueOnce(order({ status: 'VERIFIED', report: draft({ status: 'FINAL' }) }) as never);
    await radiologyService.addAddendum(staff, 'order-1', { version: 1, text: 'Small left effusion missed.', reason: 'Review' });
    expect(repo.createAddendum).toHaveBeenCalledWith(expect.objectContaining({ orderId: 'order-1', text: 'Small left effusion missed.' }), tx);
    expect(repo.updateReport).not.toHaveBeenCalled();
    await expect(radiologyService.addAddendum(staff, 'order-1', { version: 1, text: 'Note', reason: null })).rejects.toMatchObject({ code: 'INVALID_STATUS_CHANGE' });
  });

  it('hides a draft report outside radiology', async () => {
    vi.mocked(repo.find).mockResolvedValueOnce(order({ status: 'REPORTED', report: draft() }) as never);
    expect((await radiologyService.getOrder(ward, 'order-1')).report).toBeNull();
    vi.mocked(repo.find).mockResolvedValueOnce(order({ status: 'VERIFIED', report: draft({ status: 'FINAL' }) }) as never);
    expect((await radiologyService.getOrder(ward, 'order-1')).report?.impression).toBe('Normal study.');
    expect(auditService.record).toHaveBeenCalledWith(ward, expect.objectContaining({ action: 'read', patientId: 'patient-1' }));
  });
});
