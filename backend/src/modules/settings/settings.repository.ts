import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import type { ResetRule } from './id-formats.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';
import { orderByFor, skipTake } from '../../common/pagination.ts';
import type { ListDepartmentsQuery, ListServicesQuery, ListTaxesQuery } from './settings.schemas.ts';

const serviceInclude = {
  department: { select: { id: true, name: true } },
  tax: { select: { id: true, name: true, rateBasisPoints: true } },
} satisfies Prisma.ServiceItemInclude;

export const settingsRepository = {
  // ---- Hospital and branches ----

  // The public website: one hospital per installation (README, open questions), and its default
  // branch's active departments. Selects only what is safe to show anyone.
  // The public website: the hospital named by PUBLIC_HOSPITAL_ID, or the first one while a
  // single hospital uses the installation (decision 0014).
  async findPublicHospital(hospitalId?: string) {
    const hospital = await prisma.hospital.findFirst({
      where: hospitalId ? { id: hospitalId } : {},
      orderBy: { createdAt: 'asc' },
      select: {
        name: true,
        logoUrl: true,
        addressLine1: true,
        addressLine2: true,
        city: true,
        state: true,
        postalCode: true,
        phone: true,
        email: true,
        website: true,
        branches: { where: { isDefault: true }, take: 1, select: { id: true } },
      },
    });
    if (!hospital) return null;
    const { branches, ...profile } = hospital;
    const departments = branches[0]
      ? await prisma.department.findMany({ where: { branchId: branches[0].id, isActive: true }, orderBy: { name: 'asc' }, select: { name: true, kind: true } })
      : [];
    return { ...profile, departments };
  },

  async findHospital(id: string, db: Db = prisma) {
    return db.hospital.findUnique({ where: { id } });
  },

  async updateHospital(id: string, data: Prisma.HospitalUncheckedUpdateInput, db: Db = prisma, expectedVersion?: number) {
    return db.hospital.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  // Only a logo some hospital uses now is served; a replaced one stops being public.
  async findHospitalByLogoUrl(logoUrl: string) {
    return prisma.hospital.findFirst({ where: { logoUrl }, select: { id: true } });
  },

  async findBranch(id: string, db: Db = prisma) {
    return db.branch.findUnique({ where: { id } });
  },

  // ---- Departments ----

  async listDepartments(branchId: string, query: ListDepartmentsQuery) {
    const where: Prisma.DepartmentWhereInput = {
      branchId,
      kind: query.kind,
      isActive: query.isActive,
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { code: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.department.findMany({
        where,
        orderBy: orderByFor<string, Prisma.DepartmentOrderByWithRelationInput>(
          query.sort,
          { name: (d) => ({ name: d }), code: (d) => ({ code: d }), kind: (d) => ({ kind: d }) },
          [{ name: 'asc' }],
        ),
        ...skipTake(query),
      }),
      prisma.department.count({ where }),
    ]);
    return { rows, total };
  },

  async findDepartmentsByIds(branchId: string, ids: string[]) {
    return prisma.department.findMany({ where: { branchId, id: { in: ids } }, select: { id: true, name: true, isActive: true } });
  },

  async findDepartment(branchId: string, id: string, db: Db = prisma) {
    return db.department.findFirst({ where: { id, branchId } });
  },

  async createDepartment(data: Prisma.DepartmentUncheckedCreateInput, db: Db = prisma) {
    return db.department.create({ data });
  },

  async updateDepartment(id: string, data: Prisma.DepartmentUncheckedUpdateInput, db: Db = prisma, expectedVersion?: number) {
    return db.department.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  // ---- Taxes ----

  async listTaxes(hospitalId: string, query: ListTaxesQuery) {
    return prisma.tax.findMany({
      where: { hospitalId, isActive: query.isActive },
      orderBy: [{ rateBasisPoints: 'asc' }, { name: 'asc' }],
    });
  },

  async findTax(hospitalId: string, id: string, db: Db = prisma) {
    return db.tax.findFirst({ where: { id, hospitalId } });
  },

  async createTax(data: Prisma.TaxUncheckedCreateInput, db: Db = prisma) {
    return db.tax.create({ data });
  },

  async updateTax(id: string, data: Prisma.TaxUncheckedUpdateInput, db: Db = prisma, expectedVersion?: number) {
    return db.tax.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  // ---- Services (charge master) ----

  async listServices(branchId: string, query: ListServicesQuery) {
    const where: Prisma.ServiceItemWhereInput = {
      branchId,
      category: query.category,
      departmentId: query.departmentId,
      isActive: query.isActive,
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { code: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.serviceItem.findMany({
        where,
        include: serviceInclude,
        orderBy: orderByFor<string, Prisma.ServiceItemOrderByWithRelationInput>(
          query.sort,
          { name: (d) => ({ name: d }), code: (d) => ({ code: d }), price: (d) => ({ priceMinor: d }) },
          [{ name: 'asc' }],
        ),
        ...skipTake(query),
      }),
      prisma.serviceItem.count({ where }),
    ]);
    return { rows, total };
  },

  async findService(branchId: string, id: string, db: Db = prisma) {
    return db.serviceItem.findFirst({ where: { id, branchId }, include: serviceInclude });
  },

  async findServices(branchId: string, ids: string[], db: Db = prisma) {
    return db.serviceItem.findMany({ where: { branchId, id: { in: ids } }, include: serviceInclude });
  },

  async createService(data: Prisma.ServiceItemUncheckedCreateInput, db: Db = prisma) {
    return db.serviceItem.create({ data, include: serviceInclude });
  },

  async updateService(id: string, data: Prisma.ServiceItemUncheckedUpdateInput, db: Db = prisma, expectedVersion?: number) {
    return db.serviceItem.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion }, include: serviceInclude });
  },

  // ---- ID sequences ----

  async listIdSequences(branchId: string) {
    return prisma.idSequence.findMany({ where: { branchId }, orderBy: { label: 'asc' } });
  },

  async findIdSequence(branchId: string, key: string, db: Db = prisma) {
    return db.idSequence.findUnique({ where: { branchId_key: { branchId, key } } });
  },

  async updateIdSequence(id: string, data: Prisma.IdSequenceUncheckedUpdateInput, db: Db = prisma, expectedVersion?: number) {
    return db.idSequence.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  // Atomically takes the next number. The row lock from UPDATE makes concurrent callers wait,
  // so two registrations can never get the same MRN. Returns null if the sequence is missing.
  // Takes the next number in one statement, so two requests never get the same one. A rule that
  // has started a new period since the last number restarts at 1. The very first number keeps the
  // admin's starting value (continuing from an old system). Bumps the version, so an admin's edit
  // made from an older copy is refused rather than moving numbering backwards.
  async takeNextValue(branchId: string, key: string, periods: { calendarYear: number; financialYear: number }, db: Db = prisma) {
    const rows = await db.$queryRaw<{ value: number; prefix: string; include_year: boolean; padding: number; reset_rule: ResetRule }[]>`
      WITH target AS (
        SELECT id, CASE reset_rule WHEN 'FINANCIAL_YEAR' THEN ${periods.financialYear}::int ELSE ${periods.calendarYear}::int END AS period
        FROM settings.settings_id_sequence
        WHERE branch_id = ${branchId}::uuid AND key = ${key}
      )
      UPDATE settings.settings_id_sequence s
      SET next_value = CASE
            WHEN s.reset_rule <> 'NEVER' AND s.current_period IS NOT NULL AND s.current_period <> target.period THEN 2
            ELSE s.next_value + 1
          END,
          current_period = target.period,
          last_issued_at = now(),
          updated_at = now(),
          version = s.version + 1
      FROM target
      WHERE s.id = target.id
      RETURNING s.next_value - 1 AS value, s.prefix, s.include_year, s.padding, s.reset_rule`;
    return rows[0] ?? null;
  },
};
