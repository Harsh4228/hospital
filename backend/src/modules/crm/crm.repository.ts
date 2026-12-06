import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { orderByFor, skipTake } from '../../common/pagination.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';
import type { ListComplaintsQuery, ListLeadsQuery, ListReferralSourcesQuery } from './crm.schemas.ts';

const leadInclude = {
  campaign: { select: { id: true, name: true } },
  referralSource: { select: { id: true, name: true } },
  _count: { select: { tasks: { where: { status: 'OPEN' } } } },
} as const satisfies Prisma.CrmLeadInclude;

export type LeadWithRefs = Prisma.CrmLeadGetPayload<{ include: typeof leadInclude }>;

const taskInclude = { lead: { select: { id: true, fullName: true, phone: true, status: true } } } as const satisfies Prisma.CrmTaskInclude;
export type TaskWithLead = Prisma.CrmTaskGetPayload<{ include: typeof taskInclude }>;

export const crmRepository = {
  // ---- Leads -----------------------------------------------------------------------------------

  async createLead(data: Prisma.CrmLeadUncheckedCreateInput, db: Db) {
    return db.crmLead.create({ data, include: leadInclude });
  },

  async findLead(branchId: string, id: string, db: Db = prisma): Promise<LeadWithRefs | null> {
    return db.crmLead.findFirst({ where: { branchId, id }, include: leadInclude });
  },

  async updateLead(id: string, data: Prisma.CrmLeadUncheckedUpdateInput, expectedVersion: number | undefined, db: Db) {
    return db.crmLead.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion }, include: leadInclude });
  },

  async listLeads(branchId: string, query: ListLeadsQuery) {
    const where: Prisma.CrmLeadWhereInput = { branchId, status: query.status, source: query.source, ownerId: query.ownerId, campaignId: query.campaignId };
    if (query.search) {
      where.OR = [
        { fullName: { contains: query.search, mode: 'insensitive' } },
        ...(/^\d{4,}$/.test(query.search) ? [{ phone: { contains: query.search } }] : []),
      ];
    }
    const [rows, total] = await prisma.$transaction([
      prisma.crmLead.findMany({
        where,
        include: leadInclude,
        orderBy: orderByFor<string, Prisma.CrmLeadOrderByWithRelationInput>(
          query.sort,
          {
            fullName: (d) => ({ fullName: d }),
            createdAt: (d) => ({ createdAt: d }),
            nextFollowUpOn: (d) => ({ nextFollowUpOn: { sort: d, nulls: 'last' } }),
          },
          [{ createdAt: 'desc' }, { id: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.crmLead.count({ where }),
    ]);
    return { rows, total };
  },

  // Open enquiries of a campaign with their phones, for a campaign message.
  async campaignRecipients(campaignId: string, limit: number, db: Db) {
    return db.crmLead.findMany({
      where: { campaignId, status: { notIn: ['LOST'] } },
      select: { id: true, phone: true, patientId: true },
      orderBy: { createdAt: 'asc' },
      take: limit,
    });
  },

  async leadCounts(campaignIds: string[]) {
    if (campaignIds.length === 0) return new Map<string, number>();
    const rows = await prisma.crmLead.groupBy({ by: ['campaignId'], where: { campaignId: { in: campaignIds } }, _count: { _all: true } });
    return new Map(rows.map((r) => [r.campaignId!, r._count._all]));
  },

  // ---- Tasks -----------------------------------------------------------------------------------

  async createTask(data: Prisma.CrmTaskUncheckedCreateInput, db: Db) {
    return db.crmTask.create({ data, include: taskInclude });
  },

  async findTask(branchId: string, id: string, db: Db = prisma): Promise<TaskWithLead | null> {
    return db.crmTask.findFirst({ where: { branchId, id }, include: taskInclude });
  },

  async updateTask(id: string, data: Prisma.CrmTaskUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.crmTask.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion }, include: taskInclude });
  },

  async listTasks(where: Prisma.CrmTaskWhereInput, page: { page: number; pageSize: number }) {
    const [rows, total] = await prisma.$transaction([
      prisma.crmTask.findMany({ where, include: taskInclude, orderBy: [{ dueOn: 'asc' }, { createdAt: 'asc' }], ...skipTake(page) }),
      prisma.crmTask.count({ where }),
    ]);
    return { rows, total };
  },

  // ---- Campaigns -------------------------------------------------------------------------------

  async createCampaign(data: Prisma.CrmCampaignUncheckedCreateInput, db: Db) {
    return db.crmCampaign.create({ data });
  },

  async findCampaign(branchId: string, id: string, db: Db = prisma) {
    return db.crmCampaign.findFirst({ where: { branchId, id } });
  },

  async updateCampaign(id: string, data: Prisma.CrmCampaignUncheckedUpdateInput, expectedVersion: number | undefined, db: Db) {
    return db.crmCampaign.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  async listCampaigns(branchId: string, query: { page: number; pageSize: number; search?: string }) {
    const where: Prisma.CrmCampaignWhereInput = { branchId };
    if (query.search) where.name = { contains: query.search, mode: 'insensitive' };
    const [rows, total] = await prisma.$transaction([
      prisma.crmCampaign.findMany({ where, orderBy: [{ startsOn: 'desc' }, { id: 'desc' }], ...skipTake(query) }),
      prisma.crmCampaign.count({ where }),
    ]);
    return { rows, total };
  },

  // ---- Referral sources ------------------------------------------------------------------------

  async createReferralSource(data: Prisma.CrmReferralSourceUncheckedCreateInput, db: Db) {
    return db.crmReferralSource.create({ data });
  },

  async findReferralSource(branchId: string, id: string, db: Db = prisma) {
    return db.crmReferralSource.findFirst({ where: { branchId, id } });
  },

  async findReferralSourceByName(branchId: string, name: string, db: Db = prisma) {
    return db.crmReferralSource.findFirst({ where: { branchId, name: { equals: name, mode: 'insensitive' } } });
  },

  async updateReferralSource(id: string, data: Prisma.CrmReferralSourceUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.crmReferralSource.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  async listReferralSources(branchId: string, query: ListReferralSourcesQuery) {
    const where: Prisma.CrmReferralSourceWhereInput = { branchId, ...(query.activeOnly ? { isActive: true } : {}) };
    if (query.search) {
      where.OR = [{ name: { contains: query.search, mode: 'insensitive' } }, { organisation: { contains: query.search, mode: 'insensitive' } }];
    }
    const [rows, total] = await prisma.$transaction([
      prisma.crmReferralSource.findMany({ where, orderBy: [{ name: 'asc' }, { id: 'asc' }], ...skipTake(query) }),
      prisma.crmReferralSource.count({ where }),
    ]);
    return { rows, total };
  },

  // Referred enquiries logged in [start, end), for the monthly report.
  async referredLeads(branchId: string, start: Date, end: Date) {
    return prisma.crmLead.findMany({
      where: { branchId, referralSourceId: { not: null }, createdAt: { gte: start, lt: end } },
      select: { referralSourceId: true, createdAt: true, referralSource: { select: { id: true, name: true, kind: true } } },
    });
  },

  // ---- Complaints ------------------------------------------------------------------------------

  async createComplaint(data: Prisma.CrmComplaintUncheckedCreateInput, db: Db) {
    return db.crmComplaint.create({ data });
  },

  async findComplaint(branchId: string, id: string, db: Db = prisma) {
    return db.crmComplaint.findFirst({ where: { branchId, id } });
  },

  async updateComplaint(id: string, data: Prisma.CrmComplaintUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.crmComplaint.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  async listComplaints(branchId: string, query: ListComplaintsQuery) {
    const where: Prisma.CrmComplaintWhereInput = {
      branchId,
      status: query.status,
      severity: query.severity,
      category: query.category,
      assignedTo: query.assignedTo,
      patientId: query.patientId,
    };
    if (query.search) where.complainantName = { contains: query.search, mode: 'insensitive' };
    const [rows, total] = await prisma.$transaction([
      prisma.crmComplaint.findMany({
        where,
        orderBy: orderByFor<string, Prisma.CrmComplaintOrderByWithRelationInput>(
          query.sort,
          { createdAt: (d) => ({ createdAt: d }), severity: (d) => ({ severity: d }) },
          [{ createdAt: 'desc' }, { id: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.crmComplaint.count({ where }),
    ]);
    return { rows, total };
  },

  // ---- Patient merge ---------------------------------------------------------------------------

  async repointPatient(fromId: string, toId: string, db: Db) {
    await db.crmLead.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
    await db.crmComplaint.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
  },
};
