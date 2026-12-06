import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', async () => ({
  auditService: { record: vi.fn() },
  diffChanges: (await import('../../audit/audit.service.ts')).diffChanges,
}));
vi.mock('../auth/index.ts', () => ({
  usersService: { names: vi.fn(async () => new Map([['doc-1', 'Dr Doctor'], ['staff-1', 'Lab Tech']])) },
}));
vi.mock('../staff/index.ts', () => ({ staffService: { names: vi.fn(async () => new Map([['doc-1', 'Dr Meera Iyer']])) } }));
vi.mock('../../common/events.ts', () => ({ publish: vi.fn() }));
vi.mock('../patients/index.ts', () => ({
  patientsService: {
    brief: vi.fn(async (_ctx: unknown, id: string) => ({
      id,
      mrn: 'MRN-1',
      fullName: 'Asha Rao',
      gender: 'FEMALE',
      dateOfBirth: new Date('1984-03-14'),
    })),
    briefs: vi.fn(async () =>
      new Map([
        [
          'patient-1',
          { id: 'patient-1', mrn: 'MRN-1', fullName: 'Asha Rao', gender: 'FEMALE', dateOfBirth: new Date('1984-03-14') },
        ],
      ]),
    ),
  },
}));
vi.mock('../settings/index.ts', () => ({
  settingsService: {
    nextId: vi.fn(async (_ctx: unknown, key: string) => (key === 'lab_order' ? 'LAB-000001' : 'SMP-000001')),
    pricedServices: vi.fn(async () =>
      new Map([
        ['svc-cbc', { id: 'svc-cbc', code: 'CBC', name: 'Complete Blood Count', category: 'LAB_TEST', priceMinor: 45000 }],
      ]),
    ),
  },
}));
vi.mock('../billing/index.ts', () => ({ billingService: { createVisitBill: vi.fn(async () => 'bill-1') } }));
vi.mock('./lab.repository.ts', () => ({
  labRepository: {
    findTestById: vi.fn(),
    findTestsByIds: vi.fn(),
    findTestByServiceId: vi.fn(async () => null),
    findTestsByServiceIds: vi.fn(),
    findParameters: vi.fn(async () => []),
    parametersWithResults: vi.fn(async () => []),
    findOrderBySource: vi.fn(async () => null),
    setItemsStatus: vi.fn(),
    createTest: vi.fn(async (data: Record<string, unknown>) => testDef(data)),
    updateTest: vi.fn(async (_id: string, data: Record<string, unknown>) => testDef(data)),
    replaceParameters: vi.fn(),
    listTests: vi.fn(),
    findOrderById: vi.fn(),
    createOrder: vi.fn(async (data: Record<string, unknown>, items: Array<Record<string, unknown>>) =>
      orderDef({ ...data, items: items.map((i, idx) => ({ id: `item-${idx}`, ...i, results: [] })) }),
    ),
    updateOrder: vi.fn(async (_id: string, data: Record<string, unknown>) => orderDef(data)),
    updateOrderItemsStatus: vi.fn(),
    createSample: vi.fn(async (data: Record<string, unknown>) => ({ id: 'sample-1', ...data })),
    createResults: vi.fn(),
    findResultById: vi.fn(),
    createCorrectedResult: vi.fn(async (data: Record<string, unknown>) => ({ id: 'result-corrected', ...data })),
    listOrders: vi.fn(),
    setOutsource: vi.fn(),
    findPackageById: vi.fn(),
    findPackagesByIds: vi.fn(async () => []),
    findPackageByServiceId: vi.fn(async () => null),
    findPackagesByServiceIds: vi.fn(async () => []),
    createPackage: vi.fn(async (data: Record<string, unknown>) => ({ id: 'pkg-1', ...data, tests: [] })),
    updatePackage: vi.fn(),
    replacePackageTests: vi.fn(),
    listPackages: vi.fn(),
  },
}));

const { labService } = await import('./lab.service.ts');
const { labRepository: repo } = await import('./lab.repository.ts');
const { billingService } = await import('../billing/index.ts');
const { settingsService } = await import('../settings/index.ts');
const { auditService } = await import('../../audit/index.ts');

const labStaff = makeCtx(['lab.read', 'lab.tests.manage', 'lab.orders.create', 'lab.samples.collect', 'lab.results.enter', 'lab.results.verify']);
const clinician = makeCtx(['lab.read', 'lab.orders.create']);

function testDef(overrides: Record<string, unknown> = {}) {
  return {
    id: 'test-1',
    serviceId: 'svc-cbc',
    sampleType: 'BLOOD',
    turnaroundHours: 4,
    isActive: true,
    version: 1,
    parameters: [
      {
        id: 'param-hb',
        name: 'Hemoglobin',
        unit: 'g/dL',
        decimalPlaces: 1,
        defaultNormalLow: 12.0,
        defaultNormalHigh: 15.5,
        defaultCriticalLow: 7.0,
        defaultCriticalHigh: 20.0,
        position: 0,
        ranges: [],
      },
    ],
    _count: { parameters: 1 },
    ...overrides,
  };
}

function orderDef(overrides: Record<string, unknown> = {}) {
  return {
    id: 'order-1',
    orderNumber: 'LAB-000001',
    patientId: 'patient-1',
    source: 'WALK_IN',
    sourceId: null,
    orderingDoctorId: 'doc-1',
    status: 'ORDERED',
    cancelReason: null,
    cancelledAt: null,
    verifiedAt: null,
    billId: 'bill-1',
    version: 1,
    createdAt: new Date('2026-11-09T09:00:00Z'),
    items: [
      {
        id: 'item-1',
        testId: 'test-1',
        serviceId: 'svc-cbc',
        testName: 'Complete Blood Count',
        sampleId: null,
        status: 'ORDERED',
        sample: null,
        results: [],
      },
    ],
    results: [],
    ...overrides,
  };
}

describe('labService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('createTest', () => {
    it('creates a lab test linked to a service master item', async () => {
      vi.mocked(repo.findTestById).mockResolvedValue(testDef() as never);

      const result = await labService.createTest(labStaff, {
        serviceId: 'svc-cbc',
        sampleType: 'BLOOD',
        turnaroundHours: 4,
        isActive: true,
        parameters: [
          {
            name: 'Hemoglobin',
            unit: 'g/dL',
            decimalPlaces: 1,
            defaultNormalLow: 12.0,
            defaultNormalHigh: 15.5,
            defaultCriticalLow: 7.0,
            defaultCriticalHigh: 20.0,
            position: 0,
            ranges: [],
          },
        ],
      });

      expect(repo.createTest).toHaveBeenCalled();
      expect(repo.replaceParameters).toHaveBeenCalled();
      expect(auditService.record).toHaveBeenCalledWith(labStaff, expect.objectContaining({ action: 'create', entity: 'lab_test' }), expect.anything());
      expect(result.code).toBe('CBC');
      expect(result.basePrice).toBe(450);
    });
  });

  describe('createOrder', () => {
    it('places a walk-in order and generates a draft bill', async () => {
      vi.mocked(repo.findTestsByIds).mockResolvedValue([testDef()] as never);
      vi.mocked(repo.findOrderById).mockResolvedValue(orderDef() as never);

      const result = await labService.createOrder(labStaff, {
        patientId: 'patient-1',
        source: 'WALK_IN',
        sourceId: null,
        orderingDoctorId: null,
        testIds: ['test-1'],
        packageIds: [],
      });

      expect(settingsService.nextId).toHaveBeenCalledWith(labStaff, 'lab_order', expect.anything());
      expect(billingService.createVisitBill).toHaveBeenCalledWith(
        labStaff,
        expect.objectContaining({
          patientId: 'patient-1',
          fee: null,
          serviceIds: ['svc-cbc'],
        }),
        expect.anything(),
      );
      expect(repo.createOrder).toHaveBeenCalled();
      expect(result.orderNumber).toBe('LAB-000001');
    });
  });

  describe('sample collection & results verification lifecycle', () => {
    it('collects sample, enters results with flag calculation, and verifies', async () => {
      // 1. Collect sample
      vi.mocked(repo.findOrderById).mockResolvedValueOnce(orderDef({ status: 'ORDERED' }) as never);
      vi.mocked(repo.findOrderById).mockResolvedValueOnce(
        orderDef({
          status: 'COLLECTED',
          items: [
            {
              id: 'item-1',
              testId: 'test-1',
              serviceId: 'svc-cbc',
              testName: 'Complete Blood Count',
              sampleId: 'sample-1',
              status: 'COLLECTED',
              sample: { id: 'sample-1', sampleNumber: 'SMP-000001', sampleType: 'BLOOD', collectedAt: new Date(), collectedBy: labStaff.user.id },
              results: [],
            },
          ],
        }) as never,
      );

      const collected = await labService.collectSample(labStaff, 'order-1', {
        sampleType: 'BLOOD',
        version: 1,
      });

      expect(repo.createSample).toHaveBeenCalled();
      expect(collected.status).toBe('COLLECTED');

      // 2. Verify order
      const verifiedOrder = orderDef({
        status: 'RESULT_ENTERED',
        version: 2,
        results: [
          {
            id: 'res-1',
            orderId: 'order-1',
            orderItemId: 'item-1',
            parameterId: 'param-hb',
            parameterName: 'Hemoglobin',
            value: '6.5',
            numericValue: 6.5,
            flag: 'LL',
            referenceRange: '12 – 15.5 g/dL',
            enteredBy: 'tech-2',
            enteredAt: new Date(),
            previousResultId: null,
          },
        ],
      });

      vi.mocked(repo.findOrderById).mockResolvedValueOnce(verifiedOrder as never);
      vi.mocked(repo.findOrderById).mockResolvedValueOnce({
        ...verifiedOrder,
        status: 'VERIFIED',
        verifiedAt: new Date(),
      } as never);

      const verified = await labService.verifyOrder(labStaff, 'order-1', 2);
      expect(repo.updateOrder).toHaveBeenCalledWith('order-1', expect.objectContaining({ status: 'VERIFIED' }), 2, expect.anything());
      expect(verified.status).toBe('VERIFIED');
    });

    it('hides unverified results from non-lab clinicians', async () => {
      vi.mocked(repo.findOrderById).mockResolvedValue(
        orderDef({
          status: 'RESULT_ENTERED',
          items: [
            {
              id: 'item-1',
              testId: 'test-1',
              serviceId: 'svc-cbc',
              testName: 'Complete Blood Count',
              sampleId: 'sample-1',
              status: 'RESULT_ENTERED',
              sample: null,
              results: [{ id: 'res-1', value: '14.2', enteredAt: new Date() }],
            },
          ],
        }) as never,
      );

      const visibleToClinician = await labService.getOrder(clinician, 'order-1');
      expect(visibleToClinician.items[0]!.results).toEqual([]);

      const visibleToLab = await labService.getOrder(labStaff, 'order-1');
      expect(visibleToLab.items[0]!.results.length).toBe(1);
    });
  });
});

const { publish } = await import('../../common/events.ts');
const { currentResults, judge, outsourceSummary } = await import('./lab.service.ts');

function result(overrides: Record<string, unknown> = {}) {
  return {
    id: 'res-1',
    orderId: 'order-1',
    orderItemId: 'item-1',
    parameterId: 'param-hb',
    parameterName: 'Hemoglobin',
    value: '13.0',
    numericValue: 13,
    unit: 'g/dL',
    referenceRange: '12 – 15.5 g/dL',
    flag: 'NORMAL',
    notes: null,
    isCorrected: false,
    correctionReason: null,
    previousResultId: null,
    enteredBy: 'tech-2',
    enteredAt: new Date('2026-11-09T10:00:00Z'),
    version: 1,
    ...overrides,
  };
}

const collectedAt = new Date('2026-11-09T09:30:00Z');
function orderWith(status: string, results: Array<Record<string, unknown>>, extra: Record<string, unknown> = {}) {
  return orderDef({
    status,
    version: 2,
    results,
    items: [
      {
        id: 'item-1',
        testId: 'test-1',
        serviceId: 'svc-cbc',
        testName: 'Complete Blood Count',
        sampleId: 'sample-1',
        status,
        sample: { id: 'sample-1', sampleNumber: 'SMP-000001', sampleType: 'BLOOD', collectedAt, collectedBy: 'tech-1' },
        results,
      },
    ],
    ...extra,
  });
}

const hbParam = {
  id: 'param-hb',
  testId: 'test-1',
  name: 'Hemoglobin',
  unit: 'g/dL',
  defaultNormalLow: 12,
  defaultNormalHigh: 15.5,
  defaultCriticalLow: 7,
  defaultCriticalHigh: 20,
  ranges: [{ gender: 'FEMALE', minAgeMonths: 0, maxAgeMonths: 2400, normalLow: 11.5, normalHigh: 15, criticalLow: 7, criticalHigh: 20 }],
};

describe('lab order rules', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('verifyOrder', () => {
    it('refuses when the verifier entered any of the results (SAME_PERSON_VERIFY)', async () => {
      vi.mocked(repo.findOrderById).mockResolvedValueOnce(
        orderWith('RESULT_ENTERED', [result({ enteredBy: labStaff.user.id })]) as never,
      );
      await expect(labService.verifyOrder(labStaff, 'order-1', 2)).rejects.toMatchObject({ code: 'SAME_PERSON_VERIFY', status: 422 });
      expect(repo.updateOrder).not.toHaveBeenCalled();
    });

    it('counts a replaced result entered by the verifier too', async () => {
      vi.mocked(repo.findOrderById).mockResolvedValueOnce(
        orderWith('RESULT_ENTERED', [
          result({ id: 'old', enteredBy: labStaff.user.id }),
          result({ id: 'new', previousResultId: 'old', enteredBy: 'tech-2' }),
        ]) as never,
      );
      await expect(labService.verifyOrder(labStaff, 'order-1', 2)).rejects.toMatchObject({ code: 'SAME_PERSON_VERIFY' });
    });

    it('reads the order inside the transaction and checks status and version there', async () => {
      vi.mocked(repo.findOrderById).mockResolvedValueOnce(orderWith('COLLECTED', []) as never);
      await expect(labService.verifyOrder(labStaff, 'order-1', 2)).rejects.toMatchObject({ code: 'CONFLICT' });
      expect(repo.findOrderById).toHaveBeenCalledWith(labStaff.user.branchId, 'order-1', expect.objectContaining({ __tx: true }));

      vi.mocked(repo.findOrderById).mockResolvedValueOnce(orderWith('RESULT_ENTERED', [result()]) as never);
      await expect(labService.verifyOrder(labStaff, 'order-1', 1)).rejects.toMatchObject({ code: 'STALE_RECORD' });
    });

    it('refuses while a test on the order has no result', async () => {
      const order = orderWith('RESULT_ENTERED', [result()]);
      (order.items as Array<Record<string, unknown>>).push({ id: 'item-2', testId: 'test-2', serviceId: 'svc-lft', testName: 'Liver Function', sampleId: 'sample-1', status: 'COLLECTED', sample: null, results: [] });
      vi.mocked(repo.findOrderById).mockResolvedValueOnce(order as never);
      await expect(labService.verifyOrder(labStaff, 'order-1', 2)).rejects.toMatchObject({ code: 'RESULTS_INCOMPLETE' });
    });

    it('publishes LabResultVerified, and LabCriticalResult only for critical results in force', async () => {
      const results = [
        result({ id: 'old', flag: 'LL', value: '5.0' }),
        result({ id: 'new', previousResultId: 'old', flag: 'NORMAL' }),
        result({ id: 'plt', parameterId: 'param-plt', parameterName: 'Platelets', flag: 'HH', value: '900' }),
      ];
      vi.mocked(repo.findOrderById).mockResolvedValueOnce(orderWith('RESULT_ENTERED', results) as never);
      vi.mocked(repo.findOrderById).mockResolvedValueOnce(orderWith('VERIFIED', results) as never);
      await labService.verifyOrder(labStaff, 'order-1', 2);

      const events = vi.mocked(publish).mock.calls.map((c) => c[1] as { name: string; parameterName?: string });
      expect(events.map((e) => e.name)).toEqual(['LabResultVerified', 'LabCriticalResult']);
      expect(events[1]!.parameterName).toBe('Platelets');
    });
  });

  describe('collectSample', () => {
    it('reads inside the transaction and refuses a stale version or a collected order', async () => {
      vi.mocked(repo.findOrderById).mockResolvedValueOnce(orderDef({ status: 'COLLECTED', version: 2 }) as never);
      await expect(labService.collectSample(labStaff, 'order-1', { sampleType: 'BLOOD', version: 2 })).rejects.toMatchObject({ code: 'CONFLICT' });
      expect(repo.findOrderById).toHaveBeenCalledWith(labStaff.user.branchId, 'order-1', expect.objectContaining({ __tx: true }));

      vi.mocked(repo.findOrderById).mockResolvedValueOnce(orderDef({ status: 'ORDERED', version: 3 }) as never);
      await expect(labService.collectSample(labStaff, 'order-1', { sampleType: 'BLOOD', version: 2 })).rejects.toMatchObject({ code: 'STALE_RECORD' });
      expect(repo.createSample).not.toHaveBeenCalled();
    });
  });

  describe('enterResults', () => {
    const entry = (overrides: Record<string, unknown> = {}) => ({ orderItemId: 'item-1', parameterId: 'param-hb', value: '6.5', notes: null, ...overrides }) as never;

    it('flags against the band for sex and age at collection, and freezes unit and range on the row', async () => {
      vi.mocked(repo.findOrderById).mockResolvedValueOnce(orderWith('COLLECTED', []) as never);
      vi.mocked(repo.findParameters).mockResolvedValueOnce([hbParam] as never);
      vi.mocked(repo.findOrderById).mockResolvedValueOnce(orderWith('RESULT_ENTERED', []) as never);

      await labService.enterResults(labStaff, 'order-1', { results: [entry()], version: 2 });

      expect(repo.findOrderById).toHaveBeenNthCalledWith(1, labStaff.user.branchId, 'order-1', expect.objectContaining({ __tx: true }));
      const rows = vi.mocked(repo.createResults).mock.calls[0]![0] as Array<Record<string, unknown>>;
      expect(rows[0]).toMatchObject({ flag: 'LL', unit: 'g/dL', referenceRange: '11.5 – 15 g/dL', numericValue: 6.5, previousResultId: null, enteredBy: labStaff.user.id });
    });

    it('re-entering a value adds a row that replaces the old one', async () => {
      vi.mocked(repo.findOrderById).mockResolvedValueOnce(orderWith('RESULT_ENTERED', [result({ id: 'res-1' })]) as never);
      vi.mocked(repo.findParameters).mockResolvedValueOnce([hbParam] as never);
      vi.mocked(repo.findOrderById).mockResolvedValueOnce(orderWith('RESULT_ENTERED', []) as never);

      await labService.enterResults(labStaff, 'order-1', { results: [entry({ value: '13.1' })], version: 2 });
      const rows = vi.mocked(repo.createResults).mock.calls[0]![0] as Array<Record<string, unknown>>;
      expect(rows[0]).toMatchObject({ previousResultId: 'res-1', flag: 'NORMAL' });
    });

    it('refuses a result for an item or parameter that is not on the order', async () => {
      vi.mocked(repo.findOrderById).mockResolvedValueOnce(orderWith('COLLECTED', []) as never);
      vi.mocked(repo.findParameters).mockResolvedValueOnce([hbParam] as never);
      await expect(labService.enterResults(labStaff, 'order-1', { results: [entry({ orderItemId: 'other-item' })], version: 2 })).rejects.toMatchObject({ code: 'INVALID_RESULT' });

      vi.mocked(repo.findOrderById).mockResolvedValueOnce(orderWith('COLLECTED', []) as never);
      vi.mocked(repo.findParameters).mockResolvedValueOnce([{ ...hbParam, testId: 'test-other' }] as never);
      await expect(labService.enterResults(labStaff, 'order-1', { results: [entry()], version: 2 })).rejects.toMatchObject({ code: 'INVALID_RESULT' });
      expect(repo.createResults).not.toHaveBeenCalled();
    });

    it('refuses once verified', async () => {
      vi.mocked(repo.findOrderById).mockResolvedValueOnce(orderWith('VERIFIED', [result()]) as never);
      await expect(labService.enterResults(labStaff, 'order-1', { results: [entry()], version: 2 })).rejects.toMatchObject({ code: 'CONFLICT' });
    });
  });

  describe('correctResult', () => {
    it('adds a new version pointing at the old one, audited with the change and reason', async () => {
      vi.mocked(repo.findOrderById).mockResolvedValueOnce(orderWith('VERIFIED', [result()]) as never);
      vi.mocked(repo.findParameters).mockResolvedValueOnce([hbParam] as never);
      vi.mocked(repo.findOrderById).mockResolvedValueOnce(orderWith('VERIFIED', [result()]) as never);

      await labService.correctResult(labStaff, 'order-1', { resultId: 'res-1', value: '25', reason: 'Clerical error', version: 2 });

      expect(repo.findOrderById).toHaveBeenNthCalledWith(1, labStaff.user.branchId, 'order-1', expect.objectContaining({ __tx: true }));
      expect(repo.createCorrectedResult).toHaveBeenCalledWith(
        expect.objectContaining({ previousResultId: 'res-1', isCorrected: true, correctionReason: 'Clerical error', value: '25', flag: 'HH', version: 2 }),
        expect.anything(),
      );
      expect(auditService.record).toHaveBeenCalledWith(
        labStaff,
        expect.objectContaining({ entity: 'lab_result', changes: expect.objectContaining({ value: { from: '13.0', to: '25' } }) }),
        expect.anything(),
      );
      expect(publish).toHaveBeenCalledWith(labStaff, expect.objectContaining({ name: 'LabCriticalResult', flag: 'HH' }), expect.anything());
    });

    it('refuses to correct a value that was already replaced, or an unverified order', async () => {
      vi.mocked(repo.findOrderById).mockResolvedValueOnce(
        orderWith('VERIFIED', [result({ id: 'res-1' }), result({ id: 'res-2', previousResultId: 'res-1', isCorrected: true })]) as never,
      );
      await expect(labService.correctResult(labStaff, 'order-1', { resultId: 'res-1', value: '14', reason: 'x', version: 2 })).rejects.toMatchObject({ code: 'RESULT_SUPERSEDED' });

      vi.mocked(repo.findOrderById).mockResolvedValueOnce(orderWith('RESULT_ENTERED', [result()]) as never);
      await expect(labService.correctResult(labStaff, 'order-1', { resultId: 'res-1', value: '14', reason: 'x', version: 2 })).rejects.toMatchObject({ code: 'CONFLICT' });
      expect(repo.createCorrectedResult).not.toHaveBeenCalled();
    });
  });

  describe('result visibility', () => {
    it('shows only results in force, with the corrected-from value', async () => {
      vi.mocked(repo.findOrderById).mockResolvedValueOnce(
        orderWith('VERIFIED', [result({ id: 'res-1', value: '13.0' }), result({ id: 'res-2', value: '14.0', previousResultId: 'res-1', isCorrected: true, correctionReason: 'Typo' })]) as never,
      );
      const order = await labService.getOrder(clinician, 'order-1');
      expect(order.items[0]!.results.map((r) => [r.id, r.previousValue])).toEqual([['res-2', '13.0']]);
    });

    it('hides abnormal and critical flags in the list from non-lab staff until verified', async () => {
      const row = (status: string) => ({ ...orderDef({ status }), items: [{ id: 'item-1', status }], results: [{ id: 'r', flag: 'HH', previousResultId: null }] });
      vi.mocked(repo.listOrders).mockResolvedValue({ rows: [row('RESULT_ENTERED'), row('VERIFIED')], total: 2 } as never);

      const forClinician = await labService.listOrders(clinician, { page: 1, pageSize: 25 } as never);
      expect(forClinician.data.map((o) => o.hasCritical)).toEqual([false, true]);
      const forLab = await labService.listOrders(labStaff, { page: 1, pageSize: 25 } as never);
      expect(forLab.data.map((o) => o.hasCritical)).toEqual([true, true]);
    });
  });

  describe('updateTest', () => {
    it('refuses to remove a parameter that already has results', async () => {
      vi.mocked(repo.findTestById).mockResolvedValueOnce(testDef() as never);
      vi.mocked(repo.parametersWithResults).mockResolvedValueOnce(['Hemoglobin']);
      await expect(labService.updateTest(labStaff, 'test-1', { parameters: [], version: 1 } as never)).rejects.toMatchObject({ code: 'PARAMETER_IN_USE' });
      expect(repo.replaceParameters).not.toHaveBeenCalled();
    });
  });

  describe('helpers', () => {
    it('currentResults drops replaced rows', () => {
      expect(currentResults([{ id: 'a', previousResultId: null }, { id: 'b', previousResultId: 'a' }]).map((r) => r.id)).toEqual(['b']);
    });

    it('judge uses age at collection and leaves text values unflagged', () => {
      const infant = { ...hbParam, ranges: [{ gender: 'ANY', minAgeMonths: 0, maxAgeMonths: 11, normalLow: 9, normalHigh: 14, criticalLow: 5, criticalHigh: 20 }] };
      const patient = { gender: 'MALE', dateOfBirth: new Date('2026-01-15') };
      // 10 months old at collection: the infant band applies, so 10 is normal (adult default would say L).
      expect(judge(infant as never, '10', patient, new Date('2026-11-20')).flag).toBe('NORMAL');
      expect(judge(infant as never, 'Positive', patient, new Date('2026-11-20')).flag).toBeNull();
    });
  });
});

// ---- Lab extras: packages and outsourced tests ----------------------------------

const serviceMap = new Map([
  ['svc-cbc', { id: 'svc-cbc', code: 'CBC', name: 'Complete Blood Count', category: 'LAB_TEST', priceMinor: 45000, isActive: true }],
  ['svc-lft', { id: 'svc-lft', code: 'LFT', name: 'Liver Function Test', category: 'LAB_TEST', priceMinor: 60000, isActive: true }],
  ['svc-fbc', { id: 'svc-fbc', code: 'FBC', name: 'Full Body Checkup', category: 'LAB_TEST', priceMinor: 90000, isActive: true }],
  ['svc-xray', { id: 'svc-xray', code: 'XR', name: 'Chest X-ray', category: 'IMAGING', priceMinor: 30000, isActive: true }],
]);
const pkgRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'pkg-1',
  serviceId: 'svc-fbc',
  description: null,
  isActive: true,
  version: 1,
  tests: [{ testId: 'test-1' }, { testId: 'test-2' }],
  ...overrides,
});
const lft = () => testDef({ id: 'test-2', serviceId: 'svc-lft' });
const walkIn = (testIds: string[], packageIds: string[]) => ({
  patientId: 'patient-1',
  source: 'WALK_IN' as const,
  sourceId: null,
  orderingDoctorId: null,
  testIds,
  packageIds,
});
const collectedItem = (overrides: Record<string, unknown> = {}) => ({
  id: 'item-1',
  testId: 'test-1',
  serviceId: 'svc-cbc',
  testName: 'Complete Blood Count',
  sampleId: 'sample-1',
  status: 'COLLECTED',
  sample: { id: 'sample-1', sampleNumber: 'SMP-1', sampleType: 'BLOOD', collectedAt: new Date('2026-12-01T08:00:00Z'), collectedBy: 'staff-1' },
  results: [],
  packageId: null,
  packageName: null,
  outsourceLabName: null,
  outsourcedAt: null,
  outsourcedBy: null,
  outsourceExpectedAt: null,
  outsourceReference: null,
  outsourceReceivedAt: null,
  outsourceReceivedBy: null,
  ...overrides,
});

describe('lab packages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(settingsService.pricedServices).mockResolvedValue(serviceMap as never);
  });

  it('bills a package as one line at its package price and orders every test in it', async () => {
    vi.mocked(repo.findPackagesByIds).mockResolvedValueOnce([pkgRow()] as never);
    vi.mocked(repo.findTestsByIds).mockResolvedValueOnce([testDef(), lft()] as never);
    vi.mocked(repo.findOrderById).mockResolvedValue(orderDef() as never);

    await labService.createOrder(labStaff, walkIn([], ['pkg-1']));

    expect(vi.mocked(billingService.createVisitBill).mock.calls[0]![1].serviceIds).toEqual(['svc-fbc']);
    const items = vi.mocked(repo.createOrder).mock.calls[0]![1];
    expect(items.map((i) => [i.testId, i.packageId, i.packageName])).toEqual([
      ['test-1', 'pkg-1', 'Full Body Checkup'],
      ['test-2', 'pkg-1', 'Full Body Checkup'],
    ]);
  });

  it('does a test that is also in an ordered package once, billed with the package', async () => {
    vi.mocked(repo.findPackagesByIds).mockResolvedValueOnce([pkgRow()] as never);
    vi.mocked(repo.findTestsByIds).mockResolvedValueOnce([testDef(), lft()] as never);
    vi.mocked(repo.findOrderById).mockResolvedValue(orderDef() as never);

    await labService.createOrder(labStaff, walkIn(['test-1'], ['pkg-1']));

    expect(repo.findTestsByIds).toHaveBeenCalledWith(labStaff.user.branchId, ['test-1', 'test-2']);
    expect(vi.mocked(billingService.createVisitBill).mock.calls[0]![1].serviceIds).toEqual(['svc-fbc']);
    expect(vi.mocked(repo.createOrder).mock.calls[0]![1]).toHaveLength(2);
  });

  it('refuses an inactive package', async () => {
    vi.mocked(repo.findPackagesByIds).mockResolvedValueOnce([pkgRow({ isActive: false })] as never);
    await expect(labService.createOrder(labStaff, walkIn([], ['pkg-1']))).rejects.toMatchObject({ code: 'PACKAGE_INACTIVE' });
    expect(repo.createOrder).not.toHaveBeenCalled();
  });

  it('creates a package priced by a LAB_TEST service, audited', async () => {
    vi.mocked(repo.findTestsByIds).mockResolvedValue([testDef(), lft()] as never);
    vi.mocked(repo.findPackageById).mockResolvedValue(pkgRow() as never);

    const pkg = await labService.createPackage(labStaff, { serviceId: 'svc-fbc', description: null, isActive: true, testIds: ['test-1', 'test-2', 'test-1'] });

    expect(repo.replacePackageTests).toHaveBeenCalledWith('pkg-1', labStaff.user.hospitalId, labStaff.user.branchId, labStaff.user.id, ['test-1', 'test-2'], expect.anything());
    expect(auditService.record).toHaveBeenCalledWith(labStaff, expect.objectContaining({ action: 'create', entity: 'lab_package' }), expect.anything());
    expect(pkg).toMatchObject({ code: 'FBC', priceMinor: 90000, testsTotalMinor: 105000, testCount: 2 });
  });

  it('refuses a package service that is not a lab service, is a single test, or has fewer than two tests', async () => {
    const body = { description: null, isActive: true, testIds: ['test-1', 'test-2'] };
    await expect(labService.createPackage(labStaff, { ...body, serviceId: 'svc-xray' })).rejects.toMatchObject({ code: 'INVALID_SERVICE' });
    vi.mocked(repo.findTestByServiceId).mockResolvedValueOnce(testDef() as never);
    await expect(labService.createPackage(labStaff, { ...body, serviceId: 'svc-cbc' })).rejects.toMatchObject({ status: 409 });
    await expect(labService.createPackage(labStaff, { ...body, serviceId: 'svc-fbc', testIds: ['test-1', 'test-1'] })).rejects.toMatchObject({
      code: 'PACKAGE_TOO_SMALL',
    });
    expect(repo.createPackage).not.toHaveBeenCalled();
  });

  it('checks the version on update and audits the changed fields', async () => {
    vi.mocked(repo.findPackageById).mockResolvedValue(pkgRow({ version: 3 }) as never);
    vi.mocked(repo.findTestsByIds).mockResolvedValue([testDef(), lft()] as never);
    await expect(labService.updatePackage(labStaff, 'pkg-1', { isActive: false, version: 2 } as never)).rejects.toMatchObject({ status: 409 });
    expect(repo.updatePackage).not.toHaveBeenCalled();

    await labService.updatePackage(labStaff, 'pkg-1', { isActive: false, version: 3 } as never);
    expect(repo.updatePackage).toHaveBeenCalledWith('pkg-1', expect.objectContaining({ isActive: false }), 3, expect.anything());
    expect(repo.replacePackageTests).not.toHaveBeenCalled();
    expect(auditService.record).toHaveBeenCalledWith(
      labStaff,
      expect.objectContaining({ entity: 'lab_package', changes: { isActive: { from: true, to: false } } }),
      expect.anything(),
    );
  });
});

describe('outsourced tests', () => {
  beforeEach(() => vi.clearAllMocks());

  it('marks collected tests as sent out, inside the transaction, with version check and audit', async () => {
    vi.mocked(repo.findOrderById).mockResolvedValue(orderDef({ status: 'COLLECTED', items: [collectedItem()] }) as never);
    await labService.outsourceItems(labStaff, 'order-1', {
      orderItemIds: ['item-1'],
      labName: 'City Reference Lab',
      sentAt: '2026-12-01T09:00:00Z',
      expectedAt: '2026-12-03T09:00:00Z',
      reference: 'CRL-77',
      version: 1,
    });
    expect(repo.setOutsource).toHaveBeenCalledWith(
      ['item-1'],
      expect.objectContaining({
        outsourceLabName: 'City Reference Lab',
        outsourceReference: 'CRL-77',
        outsourcedBy: labStaff.user.id,
        outsourceExpectedAt: new Date('2026-12-03T09:00:00Z'),
      }),
      expect.anything(),
    );
    expect(repo.updateOrder).toHaveBeenCalledWith('order-1', expect.anything(), 1, expect.anything());
    expect(auditService.record).toHaveBeenCalledWith(labStaff, expect.objectContaining({ entity: 'lab_order', patientId: 'patient-1' }), expect.anything());
  });

  it('refuses a stale version, an uncollected order, an expected date before sending, or sending twice', async () => {
    const body = { orderItemIds: ['item-1'], labName: 'City Lab', expectedAt: null, reference: null, version: 1 };
    vi.mocked(repo.findOrderById).mockResolvedValueOnce(orderDef({ status: 'COLLECTED', version: 2, items: [collectedItem()] }) as never);
    await expect(labService.outsourceItems(labStaff, 'order-1', body)).rejects.toMatchObject({ status: 409 });
    vi.mocked(repo.findOrderById).mockResolvedValueOnce(orderDef() as never);
    await expect(labService.outsourceItems(labStaff, 'order-1', body)).rejects.toMatchObject({ status: 409 });
    vi.mocked(repo.findOrderById).mockResolvedValueOnce(orderDef({ status: 'COLLECTED', items: [collectedItem()] }) as never);
    await expect(
      labService.outsourceItems(labStaff, 'order-1', { ...body, sentAt: '2026-12-02T09:00:00Z', expectedAt: '2026-12-01T09:00:00Z' }),
    ).rejects.toMatchObject({ code: 'INVALID_DATE' });
    vi.mocked(repo.findOrderById).mockResolvedValueOnce(
      orderDef({ status: 'COLLECTED', items: [collectedItem({ outsourcedAt: new Date('2026-12-01T09:00:00Z'), outsourceLabName: 'City Lab' })] }) as never,
    );
    await expect(labService.outsourceItems(labStaff, 'order-1', body)).rejects.toMatchObject({ code: 'ALREADY_OUTSOURCED' });
    expect(repo.setOutsource).not.toHaveBeenCalled();
  });

  it('blocks result entry until the outside report is received', async () => {
    const sent = collectedItem({ outsourcedAt: new Date('2026-12-01T09:00:00Z'), outsourceLabName: 'City Lab' });
    vi.mocked(repo.findOrderById).mockResolvedValueOnce(orderDef({ status: 'COLLECTED', items: [sent] }) as never);
    vi.mocked(repo.findParameters).mockResolvedValueOnce([hbParam] as never);
    await expect(
      labService.enterResults(labStaff, 'order-1', { results: [{ orderItemId: 'item-1', parameterId: 'param-hb', value: '12', notes: null }], version: 1 }),
    ).rejects.toMatchObject({ code: 'OUTSOURCE_PENDING' });
    expect(repo.createResults).not.toHaveBeenCalled();
  });

  it('records the received time, not before it was sent', async () => {
    const sent = collectedItem({ outsourcedAt: new Date('2026-12-01T09:00:00Z'), outsourceLabName: 'City Lab' });
    vi.mocked(repo.findOrderById).mockResolvedValue(orderDef({ status: 'COLLECTED', items: [sent] }) as never);
    await expect(
      labService.receiveOutsourced(labStaff, 'order-1', { orderItemIds: ['item-1'], receivedAt: '2026-11-30T09:00:00Z', version: 1 }),
    ).rejects.toMatchObject({ code: 'INVALID_DATE' });
    await labService.receiveOutsourced(labStaff, 'order-1', { orderItemIds: ['item-1'], receivedAt: '2026-12-02T09:00:00Z', version: 1 });
    expect(repo.setOutsource).toHaveBeenCalledWith(['item-1'], expect.objectContaining({ outsourceReceivedAt: new Date('2026-12-02T09:00:00Z') }), expect.anything());
  });

  it('refuses to receive a test that was not sent out', async () => {
    vi.mocked(repo.findOrderById).mockResolvedValue(orderDef({ status: 'COLLECTED', items: [collectedItem()] }) as never);
    await expect(labService.receiveOutsourced(labStaff, 'order-1', { orderItemIds: ['item-1'], version: 1 })).rejects.toMatchObject({ code: 'NOT_OUTSOURCED' });
  });

  it('summarises outsourced and overdue items for the worklist', () => {
    const now = new Date('2026-12-05T00:00:00Z');
    const sent = { outsourcedAt: new Date('2026-12-01'), outsourceReceivedAt: null, outsourceExpectedAt: new Date('2026-12-03') };
    const onTime = { ...sent, outsourceExpectedAt: new Date('2026-12-09') };
    const back = { ...sent, outsourceReceivedAt: new Date('2026-12-02') };
    const local = { outsourcedAt: null, outsourceReceivedAt: null, outsourceExpectedAt: null };
    expect(outsourceSummary([sent, onTime, back, local], now)).toEqual({ outsourcedCount: 2, outsourceOverdue: true });
    expect(outsourceSummary([onTime, back], now)).toEqual({ outsourcedCount: 1, outsourceOverdue: false });
  });
});
