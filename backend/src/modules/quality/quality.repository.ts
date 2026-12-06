import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { orderByFor, skipTake } from '../../common/pagination.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';
import type { ListAuditsQuery, ListChecklistsQuery, ListIncidentsQuery, ListIndicatorsQuery } from './quality.schemas.ts';

const incidentInclude = { capas: { orderBy: [{ dueOn: 'asc' }, { createdAt: 'asc' }] } } as const satisfies Prisma.QualityIncidentInclude;
export type IncidentWithCapas = Prisma.QualityIncidentGetPayload<{ include: typeof incidentInclude }>;

const checklistInclude = { items: { orderBy: { position: 'asc' } } } as const satisfies Prisma.QualityChecklistInclude;
export type ChecklistWithItems = Prisma.QualityChecklistGetPayload<{ include: typeof checklistInclude }>;

const auditInclude = { responses: { orderBy: { position: 'asc' } } } as const satisfies Prisma.QualityAuditInclude;
export type AuditWithResponses = Prisma.QualityAuditGetPayload<{ include: typeof auditInclude }>;

export const qualityRepository = {
  // ---- Incidents -------------------------------------------------------------------------------

  async createIncident(data: Prisma.QualityIncidentUncheckedCreateInput, db: Db) {
    return db.qualityIncident.create({ data, include: incidentInclude });
  },

  async findIncident(branchId: string, id: string, db: Db = prisma): Promise<IncidentWithCapas | null> {
    return db.qualityIncident.findFirst({ where: { branchId, id }, include: incidentInclude });
  },

  async updateIncident(id: string, data: Prisma.QualityIncidentUncheckedUpdateInput, expectedVersion: number | undefined, db: Db) {
    return db.qualityIncident.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion }, include: incidentInclude });
  },

  async listIncidents(branchId: string, query: ListIncidentsQuery) {
    const where: Prisma.QualityIncidentWhereInput = { branchId, severity: query.severity, type: query.type };
    if (query.status) where.status = query.status;
    else if (query.open) where.status = { not: 'CLOSED' };
    if (query.search) {
      where.OR = [
        { incidentNumber: { contains: query.search, mode: 'insensitive' } },
        { location: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    const [rows, total] = await prisma.$transaction([
      prisma.qualityIncident.findMany({
        where,
        include: incidentInclude,
        orderBy: orderByFor<string, Prisma.QualityIncidentOrderByWithRelationInput>(
          query.sort,
          {
            occurredAt: (d) => ({ occurredAt: d }),
            severity: (d) => ({ severity: d }),
            incidentNumber: (d) => ({ incidentNumber: d }),
            createdAt: (d) => ({ createdAt: d }),
          },
          [{ occurredAt: 'desc' }, { id: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.qualityIncident.count({ where }),
    ]);
    return { rows, total };
  },

  async openIncidentsBySeverity(branchId: string) {
    return prisma.qualityIncident.groupBy({ by: ['severity'], where: { branchId, status: { not: 'CLOSED' } }, _count: { _all: true } });
  },

  // ---- CAPA ------------------------------------------------------------------------------------

  async createCapa(data: Prisma.QualityCapaUncheckedCreateInput, db: Db) {
    return db.qualityCapa.create({ data });
  },

  async findCapa(incidentId: string, id: string, db: Db = prisma) {
    return db.qualityCapa.findFirst({ where: { incidentId, id } });
  },

  async updateCapa(id: string, data: Prisma.QualityCapaUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.qualityCapa.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  async overdueCapas(branchId: string, before: Date) {
    return prisma.qualityCapa.findMany({
      where: { branchId, doneAt: null, dueOn: { lt: before } },
      include: { incident: { select: { id: true, incidentNumber: true, severity: true, status: true } } },
      orderBy: [{ dueOn: 'asc' }, { id: 'asc' }],
      take: 50,
    });
  },

  // ---- Indicators ------------------------------------------------------------------------------

  async createIndicator(data: Prisma.QualityIndicatorUncheckedCreateInput, db: Db) {
    return db.qualityIndicator.create({ data });
  },

  async findIndicator(branchId: string, id: string, db: Db = prisma) {
    return db.qualityIndicator.findFirst({ where: { branchId, id } });
  },

  async findIndicatorByCode(branchId: string, code: string, db: Db = prisma) {
    return db.qualityIndicator.findFirst({ where: { branchId, code } });
  },

  async updateIndicator(id: string, data: Prisma.QualityIndicatorUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.qualityIndicator.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  async listIndicators(branchId: string, query: ListIndicatorsQuery) {
    const where: Prisma.QualityIndicatorWhereInput = { branchId, isActive: query.isActive };
    if (query.search) {
      where.OR = [{ name: { contains: query.search, mode: 'insensitive' } }, { code: { contains: query.search, mode: 'insensitive' } }];
    }
    const [rows, total] = await prisma.$transaction([
      prisma.qualityIndicator.findMany({
        where,
        include: { values: { orderBy: { month: 'desc' }, take: 1 } },
        orderBy: orderByFor<string, Prisma.QualityIndicatorOrderByWithRelationInput>(
          query.sort,
          { name: (d) => ({ name: d }), code: (d) => ({ code: d }) },
          [{ code: 'asc' }, { id: 'asc' }],
        ),
        ...skipTake(query),
      }),
      prisma.qualityIndicator.count({ where }),
    ]);
    return { rows, total };
  },

  // Active indicators with their latest value, for the dashboard.
  async activeIndicatorsWithLatest(branchId: string) {
    return prisma.qualityIndicator.findMany({
      where: { branchId, isActive: true },
      include: { values: { orderBy: { month: 'desc' }, take: 1 } },
      orderBy: { code: 'asc' },
    });
  },

  async listValues(indicatorId: string, from: Date | undefined, to: Date | undefined) {
    return prisma.qualityIndicatorValue.findMany({
      where: { indicatorId, month: { gte: from, lte: to } },
      orderBy: { month: 'asc' },
      take: 120,
    });
  },

  async findValue(indicatorId: string, month: Date, db: Db) {
    return db.qualityIndicatorValue.findFirst({ where: { indicatorId, month } });
  },

  async createValue(data: Prisma.QualityIndicatorValueUncheckedCreateInput, db: Db) {
    return db.qualityIndicatorValue.create({ data });
  },

  async updateValue(id: string, data: Prisma.QualityIndicatorValueUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.qualityIndicatorValue.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  // ---- Checklists ------------------------------------------------------------------------------

  async createChecklist(data: Prisma.QualityChecklistUncheckedCreateInput, db: Db) {
    return db.qualityChecklist.create({ data, include: checklistInclude });
  },

  async findChecklist(branchId: string, id: string, db: Db = prisma): Promise<ChecklistWithItems | null> {
    return db.qualityChecklist.findFirst({ where: { branchId, id }, include: checklistInclude });
  },

  async findChecklistByName(branchId: string, name: string, db: Db) {
    return db.qualityChecklist.findFirst({ where: { branchId, name: { equals: name, mode: 'insensitive' } } });
  },

  // Replaces the items: past audits keep their own copy of the item text.
  async updateChecklist(id: string, data: Prisma.QualityChecklistUncheckedUpdateInput, items: string[], expectedVersion: number, db: Db) {
    await db.qualityChecklistItem.deleteMany({ where: { checklistId: id } });
    return db.qualityChecklist.update({
      where: { id, ...versionWhere(expectedVersion) },
      data: { ...data, ...bumpVersion, items: { create: items.map((text, position) => ({ text, position })) } },
      include: checklistInclude,
    });
  },

  async listChecklists(branchId: string, query: ListChecklistsQuery) {
    const where: Prisma.QualityChecklistWhereInput = { branchId, isActive: query.isActive };
    if (query.search) where.name = { contains: query.search, mode: 'insensitive' };
    const [rows, total] = await prisma.$transaction([
      prisma.qualityChecklist.findMany({
        where,
        include: checklistInclude,
        orderBy: orderByFor<string, Prisma.QualityChecklistOrderByWithRelationInput>(query.sort, { name: (d) => ({ name: d }) }, [{ name: 'asc' }, { id: 'asc' }]),
        ...skipTake(query),
      }),
      prisma.qualityChecklist.count({ where }),
    ]);
    return { rows, total };
  },

  // ---- Audits ----------------------------------------------------------------------------------

  async createAudit(data: Prisma.QualityAuditUncheckedCreateInput, db: Db) {
    return db.qualityAudit.create({ data, include: auditInclude });
  },

  async findAudit(branchId: string, id: string, db: Db = prisma): Promise<AuditWithResponses | null> {
    return db.qualityAudit.findFirst({ where: { branchId, id }, include: auditInclude });
  },

  async listAudits(branchId: string, query: ListAuditsQuery, range: { gte?: Date; lte?: Date }) {
    const where: Prisma.QualityAuditWhereInput = { branchId, checklistId: query.checklistId, departmentId: query.departmentId, auditDate: range };
    if (query.search) where.checklistName = { contains: query.search, mode: 'insensitive' };
    const [rows, total] = await prisma.$transaction([
      prisma.qualityAudit.findMany({
        where,
        include: auditInclude,
        orderBy: orderByFor<string, Prisma.QualityAuditOrderByWithRelationInput>(
          query.sort,
          { auditDate: (d) => ({ auditDate: d }), compliancePct: (d) => ({ compliancePct: { sort: d, nulls: 'last' } }) },
          [{ auditDate: 'desc' }, { id: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.qualityAudit.count({ where }),
    ]);
    return { rows, total };
  },

  // ---- Patient merge ---------------------------------------------------------------------------

  async repointPatient(fromId: string, toId: string, db: Db) {
    await db.qualityIncident.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
  },
};
