import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() }, diffChanges: vi.fn(() => null) }));
vi.mock('../settings/index.ts', () => ({ settingsService: { getHospitalSummary: vi.fn(async () => ({ name: 'City Hospital', timezone: 'Asia/Kolkata' })) } }));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map()) } }));
vi.mock('../ipd/index.ts', () => ({ ipdService: { admissionBrief: vi.fn() } }));
vi.mock('../patients/index.ts', () => ({
  patientsService: {
    allergies: vi.fn(async () => ['Peanuts']),
    briefs: vi.fn(async () => new Map([['patient-1', { id: 'patient-1', mrn: 'MRN-1', fullName: 'Asha Rao' }]])),
  },
}));
vi.mock('./diet.repository.ts', () => ({
  dietRepository: {
    lockAdmission: vi.fn(),
    findType: vi.fn(),
    findTypeByName: vi.fn(),
    createType: vi.fn(),
    findActiveOrder: vi.fn(),
    findOrder: vi.fn(),
    createOrder: vi.fn(),
    endOrder: vi.fn(),
    ordersForAdmission: vi.fn(),
    activeOrdersBetween: vi.fn(),
    servingsOn: vi.fn(),
    findServing: vi.fn(),
    createServing: vi.fn(),
  },
}));

const { auditService } = await import('../../audit/index.ts');
const { ipdService } = await import('../ipd/index.ts');
const { dietRepository: repo } = await import('./diet.repository.ts');
const { dietService } = await import('./diet.service.ts');

const ctx = makeCtx(['diet.orders.manage']);
const NOW = new Date('2026-12-06T04:00:00Z');

const admission = (status = 'ADMITTED') => ({ id: 'adm-1', admissionNumber: 'IP-1', patientId: 'patient-1', billId: null, status, wardName: 'Ward A', bedCode: 'A-1' });
const type = (o: Record<string, unknown> = {}) => ({ id: 'type-1', name: 'Diabetic', description: null, dailyChargeMinor: 15000, serviceId: null, isActive: true, version: 1, ...o });
const order = (o: Record<string, unknown> = {}) => ({
  id: 'order-1',
  admissionId: 'adm-1',
  patientId: 'patient-1',
  dietTypeId: 'type-1',
  dietType: { id: 'type-1', name: 'Diabetic' },
  texture: 'NORMAL',
  restrictions: null,
  meals: ['BREAKFAST', 'LUNCH', 'DINNER'],
  startAt: new Date('2026-12-05T00:00:00Z'),
  endAt: null,
  notes: null,
  status: 'ACTIVE',
  orderedBy: ctx.user.id,
  endedAt: null,
  endReason: null,
  createdAt: NOW,
  version: 1,
  ...o,
});

const orderInput = { dietTypeId: 'type-1', texture: 'NORMAL' as const, restrictions: null, meals: ['LUNCH' as const], startAt: null, endAt: null, notes: null };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(ipdService.admissionBrief).mockResolvedValue(admission() as never);
  vi.mocked(repo.findType).mockResolvedValue(type() as never);
  vi.mocked(repo.createOrder).mockImplementation(async (data) => order({ ...data, dietType: { id: 'type-1', name: 'Diabetic' } }) as never);
});

describe('diet types', () => {
  it('refuses a duplicate name', async () => {
    vi.mocked(repo.findTypeByName).mockResolvedValue(type() as never);
    await expect(dietService.createType(ctx, { name: 'Diabetic', description: null, dailyChargeMinor: null, serviceId: null })).rejects.toMatchObject({ code: 'DUPLICATE_DIET_TYPE' });
  });
});

describe('diet orders', () => {
  it('supersedes the active order and audits with the patient', async () => {
    vi.mocked(repo.findActiveOrder).mockResolvedValue(order({ id: 'old' }) as never);
    const result = await dietService.createOrder(ctx, 'adm-1', orderInput);
    expect(repo.lockAdmission).toHaveBeenCalledWith('adm-1', expect.anything());
    expect(repo.endOrder).toHaveBeenCalledWith('old', expect.objectContaining({ status: 'SUPERSEDED' }), undefined, expect.anything());
    expect(result.inForce).toBe(true);
    expect(auditService.record).toHaveBeenCalledWith(ctx, expect.objectContaining({ action: 'create', entity: 'diet_order', patientId: 'patient-1' }), expect.anything());
  });

  it('refuses an order for a discharged patient', async () => {
    vi.mocked(ipdService.admissionBrief).mockResolvedValue(admission('DISCHARGED') as never);
    await expect(dietService.createOrder(ctx, 'adm-1', orderInput)).rejects.toMatchObject({ code: 'ADMISSION_NOT_ACTIVE' });
    expect(repo.createOrder).not.toHaveBeenCalled();
  });

  it('refuses an inactive diet type', async () => {
    vi.mocked(repo.findType).mockResolvedValue(type({ isActive: false }) as never);
    await expect(dietService.createOrder(ctx, 'adm-1', orderInput)).rejects.toMatchObject({ code: 'DIET_TYPE_INACTIVE' });
  });

  it('shows an active order of a discharged admission as not in force, with allergies', async () => {
    vi.mocked(ipdService.admissionBrief).mockResolvedValue(admission('DISCHARGED') as never);
    vi.mocked(repo.ordersForAdmission).mockResolvedValue([order()] as never);
    const result = await dietService.admissionDiet(ctx, 'adm-1');
    expect(result.orders[0]!.inForce).toBe(false);
    expect(result.allergies).toEqual(['Peanuts']);
    expect(auditService.record).toHaveBeenCalledWith(ctx, expect.objectContaining({ action: 'read', patientId: 'patient-1' }));
  });
});

describe('kitchen', () => {
  it('lists only admitted patients, with allergies, served marks and counts per diet type', async () => {
    vi.mocked(repo.activeOrdersBetween).mockResolvedValue([order(), order({ id: 'order-2', admissionId: 'adm-2', patientId: 'patient-2' })] as never);
    vi.mocked(repo.servingsOn).mockResolvedValue([{ admissionId: 'adm-1', meal: 'BREAKFAST', servedAt: NOW, servedBy: 'u1' }] as never);
    vi.mocked(ipdService.admissionBrief).mockImplementation(async (_c, id) => (id === 'adm-1' ? admission() : { ...admission('DISCHARGED'), id: 'adm-2' }) as never);
    const result = await dietService.kitchen(ctx, '2026-12-06');
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0]!.allergies).toEqual(['Peanuts']);
    expect(result.entries[0]!.meals[0]).toMatchObject({ meal: 'BREAKFAST', servedAt: NOW.toISOString() });
    expect(result.counts).toContainEqual(expect.objectContaining({ meal: 'LUNCH', wardName: 'Ward A', dietTypeName: 'Diabetic', count: 1 }));
  });

  it('marks a meal served once', async () => {
    vi.mocked(repo.findOrder).mockResolvedValue(order() as never);
    vi.mocked(repo.findServing).mockResolvedValue(null);
    vi.mocked(repo.createServing).mockImplementation(async (data) => ({ ...data, id: 's1' }) as never);
    const result = await dietService.markServed(ctx, { orderId: 'order-1', meal: 'LUNCH', date: '2026-12-05' });
    expect(result.meal).toBe('LUNCH');
    vi.mocked(repo.findServing).mockResolvedValue({ id: 's1' } as never);
    await expect(dietService.markServed(ctx, { orderId: 'order-1', meal: 'LUNCH', date: '2026-12-05' })).rejects.toMatchObject({ code: 'ALREADY_SERVED' });
  });

  it('refuses a meal that is not on the order', async () => {
    vi.mocked(repo.findOrder).mockResolvedValue(order({ meals: ['LUNCH'] }) as never);
    await expect(dietService.markServed(ctx, { orderId: 'order-1', meal: 'DINNER', date: '2026-12-05' })).rejects.toMatchObject({ code: 'MEAL_NOT_ORDERED' });
  });
});
