import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';
import { skipTake } from '../../common/pagination.ts';
import type { ListDepartmentsQuery, ListServicesQuery, ListTaxesQuery } from './settings.schemas.ts';

const serviceInclude = {
  department: { select: { id: true, name: true } },
  tax: { select: { id: true, name: true, rateBasisPoints: true } },
} satisfies Prisma.ServiceItemInclude;

export const settingsRepository = {
  // ---- Hospital and branches ----

  async findHospital(id: string, db: Db = prisma) {
    return db.hospital.findUnique({ where: { id } });
  },

  async updateHospital(id: string, data: Prisma.HospitalUncheckedUpdateInput, db: Db = prisma, expectedVersion?: number) {
    return db.hospital.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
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
      prisma.department.findMany({ where, orderBy: { name: 'asc' }, ...skipTake(query) }),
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
      prisma.serviceItem.findMany({ where, include: serviceInclude, orderBy: { name: 'asc' }, ...skipTake(query) }),
      prisma.serviceItem.count({ where }),
    ]);
    return { rows, total };
  },

  async findService(branchId: string, id: string, db: Db = prisma) {
    return db.serviceItem.findFirst({ where: { id, branchId }, include: serviceInclude });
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
  async takeNextValue(branchId: string, key: string, year: number, db: Db = prisma) {
    const rows = await db.$queryRaw<{ value: number; prefix: string; include_year: boolean; padding: number }[]>`
      UPDATE settings_id_sequence
      SET next_value = CASE WHEN reset_yearly AND current_year IS DISTINCT FROM ${year} THEN 2 ELSE next_value + 1 END,
          current_year = ${year},
          updated_at = now()
      WHERE branch_id = ${branchId}::uuid AND key = ${key}
      RETURNING next_value - 1 AS value, prefix, include_year, padding`;
    return rows[0] ?? null;
  },
};
