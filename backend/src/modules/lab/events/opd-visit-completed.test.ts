import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OpdVisitCompletedEvent } from '../../../common/events.ts';
import { makeCtx } from '../../../test/context.ts';
import { tx } from '../../../test/mock-db.ts';

vi.mock('../../../audit/index.ts', () => ({ auditService: { record: vi.fn() } }));
vi.mock('../../settings/index.ts', () => ({
  settingsService: {
    nextId: vi.fn(async () => 'LAB-000007'),
    pricedServices: vi.fn(async () =>
      new Map([
        ['svc-cbc', { id: 'svc-cbc', name: 'Complete Blood Count', category: 'LAB_TEST' }],
        ['svc-lft', { id: 'svc-lft', name: 'Liver Function Test', category: 'LAB_TEST' }],
        ['svc-xray', { id: 'svc-xray', name: 'Chest X-ray', category: 'IMAGING' }],
      ]),
    ),
  },
}));
vi.mock('../lab.repository.ts', () => ({
  labRepository: {
    findOrderBySource: vi.fn(async () => null),
    findTestsByServiceIds: vi.fn(),
    findPackagesByServiceIds: vi.fn(async () => []),
    findTestsByIds: vi.fn(async () => []),
    createOrder: vi.fn(async () => ({ id: 'lab-order-1' })),
  },
}));

const { createOrderFromVisit } = await import('./opd-visit-completed.ts');
const { labRepository: repo } = await import('../lab.repository.ts');
const { settingsService } = await import('../../settings/index.ts');

const ctx = makeCtx(['opd.consult']);
const event = (overrides: Partial<OpdVisitCompletedEvent> = {}): OpdVisitCompletedEvent => ({
  name: 'OpdVisitCompleted',
  visitId: 'visit-1',
  patientId: 'patient-1',
  doctorId: 'doc-staff-1',
  branchId: 'branch-1',
  hospitalId: 'hospital-1',
  serviceIds: ['svc-cbc', 'svc-xray'],
  ...overrides,
});
const labTest = (id: string, serviceId: string, isActive = true) => ({ id, serviceId, isActive });

describe('OpdVisitCompleted -> lab order', () => {
  beforeEach(() => vi.clearAllMocks());

  it('looks lab tests up by the service ids on the event, lab-test services only', async () => {
    vi.mocked(repo.findTestsByServiceIds).mockResolvedValueOnce([labTest('test-cbc', 'svc-cbc')] as never);
    await createOrderFromVisit(ctx, event(), tx as never);
    expect(repo.findTestsByServiceIds).toHaveBeenCalledWith('branch-1', ['svc-cbc'], tx);
  });

  it('creates one order for the patient, ordering doctor and visit, with an item per test', async () => {
    vi.mocked(repo.findTestsByServiceIds).mockResolvedValueOnce([labTest('test-cbc', 'svc-cbc'), labTest('test-lft', 'svc-lft')] as never);
    const id = await createOrderFromVisit(ctx, event({ serviceIds: ['svc-cbc', 'svc-lft', 'svc-xray'] }), tx as never);

    expect(id).toBe('lab-order-1');
    expect(settingsService.nextId).toHaveBeenCalledWith(ctx, 'lab_order', tx);
    expect(repo.createOrder).toHaveBeenCalledWith(
      expect.objectContaining({ patientId: 'patient-1', orderingDoctorId: 'doc-staff-1', source: 'OPD', sourceId: 'visit-1', status: 'ORDERED', branchId: 'branch-1', orderNumber: 'LAB-000007' }),
      [
        expect.objectContaining({ testId: 'test-cbc', serviceId: 'svc-cbc', testName: 'Complete Blood Count', status: 'ORDERED' }),
        expect.objectContaining({ testId: 'test-lft', serviceId: 'svc-lft', testName: 'Liver Function Test', status: 'ORDERED' }),
      ],
      tx,
    );
  });

  it('does nothing a second time for the same visit', async () => {
    vi.mocked(repo.findOrderBySource).mockResolvedValueOnce({ id: 'lab-order-1' } as never);
    const id = await createOrderFromVisit(ctx, event(), tx as never);
    expect(id).toBe('lab-order-1');
    expect(repo.findOrderBySource).toHaveBeenCalledWith('branch-1', 'OPD', 'visit-1', tx);
    expect(repo.createOrder).not.toHaveBeenCalled();
  });

  it('skips imaging-only visits and inactive or undefined tests', async () => {
    await createOrderFromVisit(ctx, event({ serviceIds: ['svc-xray'] }), tx as never);
    expect(repo.findTestsByServiceIds).not.toHaveBeenCalled();

    vi.mocked(repo.findTestsByServiceIds).mockResolvedValueOnce([labTest('test-cbc', 'svc-cbc', false)] as never);
    await createOrderFromVisit(ctx, event(), tx as never);

    await createOrderFromVisit(ctx, event({ serviceIds: [] }), tx as never);
    expect(repo.createOrder).not.toHaveBeenCalled();
  });

  it('expands an ordered package into its tests, marked with the package, without doubling a test', async () => {
    vi.mocked(settingsService.pricedServices).mockResolvedValue(
      new Map([
        ['svc-cbc', { id: 'svc-cbc', name: 'Complete Blood Count', category: 'LAB_TEST' }],
        ['svc-lft', { id: 'svc-lft', name: 'Liver Function Test', category: 'LAB_TEST' }],
        ['svc-fbc', { id: 'svc-fbc', name: 'Full Body Checkup', category: 'LAB_TEST' }],
      ]) as never,
    );
    vi.mocked(repo.findPackagesByServiceIds).mockResolvedValueOnce([
      { id: 'pkg-1', serviceId: 'svc-fbc', isActive: true, tests: [{ testId: 'test-cbc' }, { testId: 'test-lft' }] },
    ] as never);
    vi.mocked(repo.findTestsByServiceIds).mockResolvedValueOnce([labTest('test-cbc', 'svc-cbc')] as never);
    vi.mocked(repo.findTestsByIds).mockResolvedValueOnce([labTest('test-cbc', 'svc-cbc'), labTest('test-lft', 'svc-lft')] as never);

    await createOrderFromVisit(ctx, event({ serviceIds: ['svc-fbc', 'svc-cbc'] }), tx as never);

    const items = vi.mocked(repo.createOrder).mock.calls[0]![1];
    expect(items).toHaveLength(2);
    expect(items.map((i) => [i.testId, i.packageId, i.packageName])).toEqual([
      ['test-cbc', 'pkg-1', 'Full Body Checkup'],
      ['test-lft', 'pkg-1', 'Full Body Checkup'],
    ]);
  });
});
