import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BRANCH_ID, HOSPITAL_ID, makeCtx } from '../../test/context.ts';
import { mockDbModule, tx } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());

// Who holds which permission in the branch.
const holdersByPermission: Record<string, string[]> = {};
vi.mock('../auth/index.ts', () => ({
  usersService: {
    idsWithPermission: vi.fn(async (_ctx: unknown, _branchId: string, permission: string) => holdersByPermission[permission] ?? []),
  },
}));

// Lab orders name the doctor's staff record; only 'staff-doctor-1' has a login (DOCTOR).
vi.mock('../staff/index.ts', () => ({
  staffService: { userId: vi.fn(async (_ctx: unknown, id: string | null) => (id === 'staff-doctor-1' ? 'doctor-1' : null)) },
}));

// An in-memory notifications table, so scoping is checked against real filters.
type Row = Record<string, unknown> & { id: string; userId: string; kind: string; readAt: Date | null; acknowledgedAt: Date | null };
let table: Row[] = [];
vi.mock('./notifications.repository.ts', () => ({
  notificationsRepository: {
    list: vi.fn(async (userId: string, opts: { unread?: boolean; critical?: boolean; skip: number; take: number }) => {
      const rows = table.filter(
        (r) => r.userId === userId && (!opts.unread || !r.readAt) && (!opts.critical || (r.kind === 'LAB_CRITICAL' && !r.acknowledgedAt)),
      );
      return { rows: rows.slice(opts.skip, opts.skip + opts.take), total: rows.length };
    }),
    countUnread: vi.fn(async (userId: string) => table.filter((r) => r.userId === userId && !r.readAt).length),
    countUnacknowledgedCritical: vi.fn(
      async (userId: string) => table.filter((r) => r.userId === userId && r.kind === 'LAB_CRITICAL' && !r.acknowledgedAt).length,
    ),
    findOwn: vi.fn(async (userId: string, id: string) => table.find((r) => r.id === id && r.userId === userId) ?? null),
    markRead: vi.fn(async (userId: string, id: string) => {
      for (const r of table) if (r.id === id && r.userId === userId && !r.readAt) r.readAt = new Date();
    }),
    markAllRead: vi.fn(async (userId: string) => {
      let n = 0;
      for (const r of table) if (r.userId === userId && !r.readAt) (r.readAt = new Date()), n++;
      return n;
    }),
    acknowledge: vi.fn(async (userId: string, id: string) => {
      for (const r of table) if (r.id === id && r.userId === userId) (r.acknowledgedAt ??= new Date()), (r.readAt ??= new Date());
    }),
    usersWithUnread: vi.fn(
      async (userIds: string[], kind: string, entityId: string) =>
        new Set(table.filter((r) => userIds.includes(r.userId) && r.kind === kind && r.entityId === entityId && !r.readAt).map((r) => r.userId)),
    ),
    createMany: vi.fn(async (rows: Record<string, unknown>[]) => {
      for (const r of rows) table.push({ id: `n-${table.length + 1}`, readAt: null, acknowledgedAt: null, ...r } as Row);
    }),
  },
}));

const { notificationsService: service } = await import('./notifications.service.ts');
const { notificationsRepository: repo } = await import('./notifications.repository.ts');

const ACTOR = '00000000-0000-7000-8000-0000000000a1';
const DOCTOR = 'doctor-1';
const DOCTOR_STAFF = 'staff-doctor-1';
const OTHER = 'other-user';
const ctx = makeCtx(['lab.results.verify']);
const as = (id: string) => makeCtx([], { id });
const ids = { branchId: BRANCH_ID, hospitalId: HOSPITAL_ID };
const sent = () => table.map((r) => ({ userId: r.userId, kind: r.kind, title: r.title, body: r.body, link: r.link }));

beforeEach(() => {
  vi.clearAllMocks();
  table = [];
  for (const key of Object.keys(holdersByPermission)) delete holdersByPermission[key];
});

describe('LabResultVerified', () => {
  const event = { name: 'LabResultVerified' as const, orderId: 'order-1', patientId: 'patient-1', orderingDoctorId: DOCTOR_STAFF, ...ids };

  it('tells the ordering doctor, with a link when they can read lab', async () => {
    holdersByPermission['lab.read'] = [DOCTOR];
    await service.onLabResultVerified(ctx, event, tx as never);
    expect(sent()).toEqual([{ userId: DOCTOR, kind: 'LAB_RESULT', title: 'Lab result ready', body: expect.any(String), link: '/lab/orders/order-1' }]);
    expect(table[0]).toMatchObject({ patientId: 'patient-1', entityId: 'order-1', hospitalId: HOSPITAL_ID, branchId: BRANCH_ID });
    expect(repo.createMany).toHaveBeenCalledWith(expect.any(Array), tx);
  });

  it('gives no link to a doctor without lab read', async () => {
    await service.onLabResultVerified(ctx, event, tx as never);
    expect(table[0]!.link).toBeNull();
  });

  it('does nothing without an ordering doctor', async () => {
    await service.onLabResultVerified(ctx, { ...event, orderingDoctorId: null }, tx as never);
    expect(table).toEqual([]);
  });

  it('does nothing when the ordering doctor has no login', async () => {
    await service.onLabResultVerified(ctx, { ...event, orderingDoctorId: 'staff-no-login' }, tx as never);
    expect(table).toEqual([]);
  });
});

describe('LabCriticalResult', () => {
  const event = {
    name: 'LabCriticalResult' as const,
    orderId: 'order-1',
    patientId: 'patient-1',
    orderingDoctorId: DOCTOR_STAFF,
    parameterName: 'Potassium',
    value: '7.1',
    flag: 'HH' as const,
    ...ids,
  };

  it('alerts the doctor and every verifier except the one who verified', async () => {
    holdersByPermission['lab.read'] = [DOCTOR, 'verifier-2', ACTOR];
    holdersByPermission['lab.results.verify'] = ['verifier-2', ACTOR];
    await service.onLabCriticalResult(ctx, event, tx as never);
    expect(table.map((r) => r.userId).sort()).toEqual([DOCTOR, 'verifier-2']);
    expect(table.every((r) => r.kind === 'LAB_CRITICAL' && r.acknowledgedAt === null)).toBe(true);
    expect(table[0]).toMatchObject({ title: 'Critical value: Potassium', body: expect.stringContaining('7.1 is critically high') });
  });

  it('hides the value from a recipient without lab read', async () => {
    holdersByPermission['lab.read'] = [];
    await service.onLabCriticalResult(ctx, event, tx as never);
    expect(sent()).toEqual([{ userId: DOCTOR, kind: 'LAB_CRITICAL', title: 'Critical lab value', body: expect.any(String), link: null }]);
    expect(JSON.stringify(table[0])).not.toContain('7.1');
    expect(JSON.stringify(table[0])).not.toContain('Potassium');
  });
});

describe('low stock', () => {
  const pharmacy = { name: 'PharmacyStockLow' as const, medicineId: 'med-1', medicineName: 'Paracetamol 500', currentStock: 4, reorderLevel: 20, ...ids };

  it('tells pharmacy managers, the actor included, once until they read it', async () => {
    holdersByPermission['pharmacy.medicines.manage'] = ['pharmacist', ACTOR];
    await service.onPharmacyStockLow(ctx, pharmacy, tx as never);
    await service.onPharmacyStockLow(ctx, { ...pharmacy, currentStock: 3 }, tx as never);
    expect(table.map((r) => r.userId).sort()).toEqual([ACTOR, 'pharmacist']);
    expect(table[0]).toMatchObject({ kind: 'PHARMACY_STOCK_LOW', title: 'Low stock: Paracetamol 500', body: '4 left, reorder level 20.' });

    await service.markRead(as('pharmacist'), table.find((r) => r.userId === 'pharmacist')!.id);
    await service.onPharmacyStockLow(ctx, pharmacy, tx as never);
    expect(table.filter((r) => r.userId === 'pharmacist')).toHaveLength(2);
  });

  it('tells store managers about store items', async () => {
    holdersByPermission['inventory.items.manage'] = ['storekeeper'];
    await service.onInventoryStockLow(
      ctx,
      { name: 'InventoryStockLow', itemId: 'item-1', itemName: 'Gloves', currentStock: 2, reorderLevel: 10, ...ids },
      tx as never,
    );
    expect(sent()).toEqual([
      { userId: 'storekeeper', kind: 'INVENTORY_STOCK_LOW', title: 'Low stock: Gloves', body: '2 left, reorder level 10.', link: '/inventory/items/item-1' },
    ]);
  });
});

describe('CssdLoadRecalled', () => {
  it('tells CSSD staff which recalled sets are still out', async () => {
    holdersByPermission['cssd.manage'] = ['cssd-tech'];
    await service.onCssdLoadRecalled(
      ctx,
      { name: 'CssdLoadRecalled', cycleId: 'cyc-1', cycleNumber: 'CSSD-2026-000001', setIds: ['s1', 's2'], issuedSets: [{ setId: 's2', code: 'LAP-01', departmentId: 'd1' }], ...ids },
      tx as never,
    );
    expect(sent()).toEqual([
      { userId: 'cssd-tech', kind: 'CSSD_RECALL', title: 'Load recalled: CSSD-2026-000001', body: '2 sets need reprocessing; 1 still out at a department: LAP-01.', link: '/cssd/cycles/cyc-1' },
    ]);
  });
});

describe('IpdPatientAdmitted', () => {
  const event = { name: 'IpdPatientAdmitted' as const, admissionId: 'adm-1', patientId: 'patient-1', wardId: 'w', bedId: 'b', ...ids };

  it('tells the admitting doctor', async () => {
    holdersByPermission['ipd.read'] = [DOCTOR, 'nurse'];
    await service.onIpdPatientAdmitted(ctx, { ...event, admittingDoctorId: DOCTOR }, tx as never);
    expect(sent()).toEqual([{ userId: DOCTOR, kind: 'IPD_ADMISSION', title: 'New admission', body: expect.any(String), link: '/ipd/adm-1' }]);
  });

  it('without a doctor, tells everyone with ipd read except the actor', async () => {
    holdersByPermission['ipd.read'] = ['nurse', ACTOR];
    await service.onIpdPatientAdmitted(ctx, event, tx as never);
    expect(table.map((r) => r.userId)).toEqual(['nurse']);
  });
});

describe('scoping to the current user', () => {
  beforeEach(async () => {
    holdersByPermission['lab.read'] = [DOCTOR];
    await service.onLabCriticalResult(
      ctx,
      { name: 'LabCriticalResult', orderId: 'o', patientId: 'p', orderingDoctorId: DOCTOR_STAFF, parameterName: 'Na', value: '110', flag: 'LL', ...ids },
      tx as never,
    );
    await service.onLabResultVerified(ctx, { name: 'LabResultVerified', orderId: 'o', patientId: 'p', orderingDoctorId: DOCTOR_STAFF, ...ids }, tx as never);
  });

  it('lists and counts only my own', async () => {
    expect((await service.list(as(DOCTOR), { page: 1, pageSize: 20 })).meta.total).toBe(2);
    expect((await service.list(as(OTHER), { page: 1, pageSize: 20 })).data).toEqual([]);
    expect(await service.counts(as(DOCTOR))).toEqual({ unread: 2, critical: 1 });
    expect(await service.counts(as(OTHER))).toEqual({ unread: 0, critical: 0 });
  });

  it("will not mark or acknowledge someone else's notification", async () => {
    const id = table[0]!.id;
    await expect(service.markRead(as(OTHER), id)).rejects.toMatchObject({ status: 404 });
    await expect(service.acknowledge(as(OTHER), id)).rejects.toMatchObject({ status: 404 });
    expect(await service.markAllRead(as(OTHER))).toEqual({ updated: 0 });
    expect(table.every((r) => !r.readAt && !r.acknowledgedAt)).toBe(true);
  });

  it('keeps a critical alert listed after reading, until acknowledged', async () => {
    await service.markAllRead(as(DOCTOR));
    expect(await service.counts(as(DOCTOR))).toEqual({ unread: 0, critical: 1 });
    const critical = table.find((r) => r.kind === 'LAB_CRITICAL')!;
    const result = await service.acknowledge(as(DOCTOR), critical.id);
    expect(result.acknowledgedAt).toBeInstanceOf(Date);
    expect(await service.counts(as(DOCTOR))).toEqual({ unread: 0, critical: 0 });
  });

  it('acknowledges only critical alerts', async () => {
    const plain = table.find((r) => r.kind === 'LAB_RESULT')!;
    await expect(service.acknowledge(as(DOCTOR), plain.id)).rejects.toMatchObject({ code: 'NOT_CRITICAL' });
  });
});
