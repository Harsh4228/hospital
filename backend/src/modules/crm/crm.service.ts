import { auditService, diffChanges } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { dayRangeIn, todayIn, zonedTime } from '../../common/time-zone.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';
import type { CrmCampaign, CrmComplaint, CrmReferralSource } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { messaging, outboundService } from '../notifications/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { crmRepository as repo, type LeadWithRefs, type TaskWithLead } from './crm.repository.ts';
import {
  COMPLAINT_TARGET_HOURS,
  type CampaignInput,
  type ComplaintInput,
  type ComplaintStatus,
  type ComplaintStatusInput,
  type CreateTaskInput,
  type LeadInput,
  type LeadStatus,
  type LeadStatusInput,
  type ListComplaintsQuery,
  type ListLeadsQuery,
  type ListReferralSourcesQuery,
  type ListTasksQuery,
  type ReferralSourceInput,
  type UpdateCampaignInput,
  type UpdateComplaintInput,
  type UpdateLeadInput,
  type UpdateReferralSourceInput,
} from './crm.schemas.ts';
import { feedbackSource } from './feedback-source.ts';

const HOUR = 3_600_000;
const MAX_CAMPAIGN_RECIPIENTS = 500;
const MAX_REPORT_MONTHS = 24;
const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });
const dayDate = (day: string) => new Date(`${day}T00:00:00Z`);
const isoDay = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);

// ---- Rules -------------------------------------------------------------------------------------

// Where an enquiry may go next. Converted and lost are final; lost is allowed from any open status.
export const LEAD_NEXT: Record<LeadStatus, LeadStatus[]> = {
  NEW: ['CONTACTED', 'APPOINTMENT_BOOKED', 'CONVERTED', 'LOST'],
  CONTACTED: ['APPOINTMENT_BOOKED', 'CONVERTED', 'LOST'],
  APPOINTMENT_BOOKED: ['CONVERTED', 'LOST'],
  CONVERTED: [],
  LOST: [],
};

// OPEN -> IN_PROGRESS -> RESOLVED -> CLOSED; OPEN may be resolved at once; RESOLVED may be reopened.
export const COMPLAINT_NEXT: Record<ComplaintStatus, ComplaintStatus[]> = {
  OPEN: ['IN_PROGRESS', 'RESOLVED'],
  IN_PROGRESS: ['RESOLVED'],
  RESOLVED: ['CLOSED', 'IN_PROGRESS'],
  CLOSED: [],
};

const closedLead = (status: LeadStatus) => status === 'CONVERTED' || status === 'LOST';

export const complaintDueBy = (from: Date, severity: keyof typeof COMPLAINT_TARGET_HOURS) => new Date(from.getTime() + COMPLAINT_TARGET_HOURS[severity] * HOUR);

// Hours from logging to resolving, one decimal.
export const tatHours = (createdAt: Date, resolvedAt: Date | null) => (resolvedAt ? Math.round(((resolvedAt.getTime() - createdAt.getTime()) / HOUR) * 10) / 10 : null);

// YYYY-MM months from `from` to `to`, inclusive.
export function monthsBetween(from: string, to: string) {
  const months: string[] = [];
  let [y, m] = from.split('-').map(Number) as [number, number];
  const [ty, tm] = to.split('-').map(Number) as [number, number];
  while (y < ty || (y === ty && m <= tm)) {
    months.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return months;
}

function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const total = y * 12 + (m - 1) + delta;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

// ---- Shapes ------------------------------------------------------------------------------------

async function timezone(ctx: AuthedContext) {
  return (await settingsService.getHospitalSummary(ctx.user.hospitalId)).timezone;
}

const userRef = (id: string | null, names: Map<string, string>) => (id ? { id, name: names.get(id) ?? null } : null);

async function presentLeads(ctx: AuthedContext, rows: LeadWithRefs[]) {
  const names = await usersService.names(ctx, rows.map((r) => r.ownerId));
  const departments = await settingsService.departmentNames(ctx, rows.map((r) => r.departmentId).filter((d): d is string => d !== null));
  return rows.map((r) => ({
    id: r.id,
    fullName: r.fullName,
    phone: r.phone,
    source: r.source,
    interest: r.interest,
    department: r.departmentId ? { id: r.departmentId, name: departments.get(r.departmentId) ?? '' } : null,
    campaign: r.campaign,
    referralSource: r.referralSource,
    status: r.status,
    lostReason: r.lostReason,
    owner: userRef(r.ownerId, names),
    nextFollowUpOn: isoDay(r.nextFollowUpOn),
    patientId: r.patientId,
    convertedAt: r.convertedAt,
    note: r.note,
    openTasks: r._count.tasks,
    createdAt: r.createdAt,
    version: r.version,
  }));
}

const presentLead = async (ctx: AuthedContext, row: LeadWithRefs) => (await presentLeads(ctx, [row]))[0]!;

async function presentTasks(ctx: AuthedContext, rows: TaskWithLead[], today: string) {
  const names = await usersService.names(ctx, rows.map((r) => r.ownerId));
  return rows.map((t) => ({
    id: t.id,
    lead: t.lead,
    owner: userRef(t.ownerId, names)!,
    dueOn: isoDay(t.dueOn)!,
    note: t.note,
    status: t.status,
    outcome: t.outcome,
    completedAt: t.completedAt,
    overdue: t.status === 'OPEN' && isoDay(t.dueOn)! < today,
    createdAt: t.createdAt,
    version: t.version,
  }));
}

function toCampaign(c: CrmCampaign, leadCount: number) {
  return {
    id: c.id,
    name: c.name,
    channel: c.channel,
    audience: c.audience,
    startsOn: isoDay(c.startsOn)!,
    endsOn: isoDay(c.endsOn),
    isActive: c.isActive,
    leadCount,
    messagesQueued: c.messagesQueued,
    lastSentAt: c.lastSentAt,
    createdAt: c.createdAt,
    version: c.version,
  };
}

function toReferralSource(r: CrmReferralSource) {
  return { id: r.id, name: r.name, kind: r.kind, phone: r.phone, organisation: r.organisation, isActive: r.isActive, createdAt: r.createdAt, version: r.version };
}

async function presentComplaints(ctx: AuthedContext, rows: CrmComplaint[]) {
  const patients = await patientsService.briefs(ctx, rows.map((r) => r.patientId).filter((p): p is string => p !== null));
  const names = await usersService.names(ctx, rows.map((r) => r.assignedTo));
  const now = new Date();
  return rows.map((c) => {
    const p = c.patientId ? patients.get(c.patientId) : undefined;
    return {
      id: c.id,
      patient: c.patientId ? { id: c.patientId, mrn: p?.mrn ?? '', fullName: p?.fullName ?? 'Unknown patient' } : null,
      complainantName: c.complainantName,
      complainantPhone: c.complainantPhone,
      category: c.category,
      severity: c.severity,
      description: c.description,
      assignedTo: userRef(c.assignedTo, names),
      status: c.status,
      resolution: c.resolution,
      resolvedAt: c.resolvedAt,
      closedAt: c.closedAt,
      dueBy: c.dueBy,
      overdue: !c.resolvedAt && c.dueBy < now,
      tatHours: tatHours(c.createdAt, c.resolvedAt),
      createdAt: c.createdAt,
      version: c.version,
    };
  });
}

const presentComplaint = async (ctx: AuthedContext, row: CrmComplaint) => (await presentComplaints(ctx, [row]))[0]!;

// ---- Checks ------------------------------------------------------------------------------------

// Users who may own CRM work: holders of crm.manage or crm.complaints.manage in the branch.
async function assigneeIds(ctx: AuthedContext, db?: Db) {
  const [manage, complaints] = await Promise.all([
    usersService.idsWithPermission(ctx, ctx.user.branchId, 'crm.manage', db),
    usersService.idsWithPermission(ctx, ctx.user.branchId, 'crm.complaints.manage', db),
  ]);
  return new Set([...manage, ...complaints]);
}

async function assertAssignee(ctx: AuthedContext, userId: string | null, db: Db) {
  if (!userId || userId === ctx.user.id) return;
  if (!(await assigneeIds(ctx, db)).has(userId)) throw businessRule('INVALID_OWNER', 'Choose a member of staff who works on enquiries or complaints.');
}

async function assertLeadRefs(ctx: AuthedContext, input: LeadInput, db: Db) {
  if (input.departmentId && !(await settingsService.getDepartment(ctx, input.departmentId))) throw businessRule('INVALID_DEPARTMENT', 'Choose a department of this branch.');
  if (input.campaignId && !(await repo.findCampaign(ctx.user.branchId, input.campaignId, db))) throw businessRule('INVALID_CAMPAIGN', 'Choose a campaign of this branch.');
  if (input.referralSourceId && !(await repo.findReferralSource(ctx.user.branchId, input.referralSourceId, db))) {
    throw businessRule('INVALID_REFERRAL_SOURCE', 'Choose a referral source from the list.');
  }
  await assertAssignee(ctx, input.ownerId, db);
}

async function leadOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findLead(ctx.user.branchId, id, db);
  if (!row) throw notFound('Enquiry');
  return row;
}

async function complaintOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findComplaint(ctx.user.branchId, id, db);
  if (!row) throw notFound('Complaint');
  return row;
}

async function campaignOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findCampaign(ctx.user.branchId, id, db);
  if (!row) throw notFound('Campaign');
  return row;
}

function assertDates(startsOn: string, endsOn: string | null) {
  if (endsOn && endsOn < startsOn) throw businessRule('INVALID_DATES', 'The campaign cannot end before it starts.');
}

export const crmService = {
  async assignees(ctx: AuthedContext) {
    const ids = [...(await assigneeIds(ctx))];
    const names = await usersService.names(ctx, ids);
    return ids.map((id) => ({ id, name: names.get(id) ?? null })).sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
  },

  // ---- Leads -----------------------------------------------------------------------------------

  async listLeads(ctx: AuthedContext, query: ListLeadsQuery) {
    const { rows, total } = await repo.listLeads(ctx.user.branchId, query);
    return toPage(await presentLeads(ctx, rows), total, query);
  },

  async getLead(ctx: AuthedContext, id: string) {
    const row = await leadOrThrow(ctx, id);
    if (row.patientId) await auditService.record(ctx, { action: 'read', entity: 'crm_lead', entityId: id, patientId: row.patientId, summary: 'Viewed an enquiry linked to a patient' });
    return presentLead(ctx, row);
  },

  async createLead(ctx: AuthedContext, input: LeadInput) {
    const row = await prisma.$transaction(async (tx) => {
      await assertLeadRefs(ctx, input, tx);
      const created = await repo.createLead(
        {
          ...scope(ctx),
          ...stamp(ctx),
          ...input,
          ownerId: input.ownerId ?? ctx.user.id,
          nextFollowUpOn: input.nextFollowUpOn ? dayDate(input.nextFollowUpOn) : null,
        },
        tx,
      );
      await auditService.record(ctx, { action: 'create', entity: 'crm_lead', entityId: created.id, summary: `Logged an enquiry (${input.source})` }, tx);
      return created;
    });
    return presentLead(ctx, row);
  },

  async updateLead(ctx: AuthedContext, id: string, input: UpdateLeadInput) {
    const { version, ...fields } = input;
    const row = await prisma.$transaction(async (tx) => {
      const before = await leadOrThrow(ctx, id, tx);
      assertVersion('enquiry', before, version);
      if (closedLead(before.status)) throw businessRule('LEAD_CLOSED', 'This enquiry is closed. It can no longer be changed.');
      await assertLeadRefs(ctx, fields, tx);
      const after = await repo.updateLead(
        id,
        { ...fields, ownerId: fields.ownerId ?? before.ownerId, nextFollowUpOn: fields.nextFollowUpOn ? dayDate(fields.nextFollowUpOn) : null, updatedBy: ctx.user.id },
        version,
        tx,
      );
      // The phone is compared but not written to the audit log.
      const changes = diffChanges(before, after, ['fullName', 'source', 'interest', 'departmentId', 'campaignId', 'referralSourceId', 'ownerId', 'nextFollowUpOn', 'note'] as const);
      await auditService.record(ctx, { action: 'update', entity: 'crm_lead', entityId: id, patientId: before.patientId, summary: `Updated an enquiry${before.phone !== after.phone ? ' (phone changed)' : ''}`, changes }, tx);
      return after;
    });
    return presentLead(ctx, row);
  },

  async changeLeadStatus(ctx: AuthedContext, id: string, input: LeadStatusInput) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await leadOrThrow(ctx, id, tx);
      assertVersion('enquiry', before, input.version);
      if (!LEAD_NEXT[before.status].includes(input.status)) {
        throw businessRule('INVALID_TRANSITION', `An enquiry that is ${before.status.toLowerCase().replace('_', ' ')} cannot be moved to ${input.status.toLowerCase().replace('_', ' ')}.`);
      }
      if (input.status === 'LOST' && !input.lostReason) throw businessRule('LOST_REASON_REQUIRED', 'Give the reason the enquiry was lost.');
      const now = new Date();
      const data: Prisma.CrmLeadUncheckedUpdateInput = { status: input.status, updatedBy: ctx.user.id };
      if (input.status === 'LOST') Object.assign(data, { lostReason: input.lostReason, closedAt: now, nextFollowUpOn: null });
      if (input.status === 'CONVERTED') {
        if (input.patientId) await patientsService.brief(ctx, input.patientId, tx);
        Object.assign(data, { patientId: input.patientId, convertedAt: now, closedAt: now, nextFollowUpOn: null });
      }
      const after = await repo.updateLead(id, data, input.version, tx);
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'crm_lead',
          entityId: id,
          patientId: after.patientId,
          summary: `Moved an enquiry from ${before.status} to ${input.status}${input.status === 'LOST' ? `: ${input.lostReason}` : ''}`,
        },
        tx,
      );
      return after;
    });
    return presentLead(ctx, row);
  },

  // ---- Tasks -----------------------------------------------------------------------------------

  async listTasks(ctx: AuthedContext, query: ListTasksQuery) {
    const today = todayIn(await timezone(ctx));
    const t = dayDate(today);
    const where: Prisma.CrmTaskWhereInput = { branchId: ctx.user.branchId, leadId: query.leadId, ownerId: query.mine ? ctx.user.id : query.ownerId };
    if (query.due === 'TODAY') Object.assign(where, { status: 'OPEN', dueOn: t });
    else if (query.due === 'OVERDUE') Object.assign(where, { status: 'OPEN', dueOn: { lt: t } });
    else if (query.due === 'OPEN') where.status = 'OPEN';
    else if (query.due === 'DONE') where.status = 'DONE';
    const { rows, total } = await repo.listTasks(where, query);
    return toPage(await presentTasks(ctx, rows, today), total, query);
  },

  async createTask(ctx: AuthedContext, input: CreateTaskInput) {
    const today = todayIn(await timezone(ctx));
    const row = await prisma.$transaction(async (tx) => {
      const lead = await leadOrThrow(ctx, input.leadId, tx);
      if (closedLead(lead.status)) throw businessRule('LEAD_CLOSED', 'This enquiry is closed. Follow-ups can no longer be added.');
      const ownerId = input.ownerId ?? lead.ownerId ?? ctx.user.id;
      await assertAssignee(ctx, ownerId, tx);
      const due = dayDate(input.dueOn);
      const created = await repo.createTask({ ...scope(ctx), ...stamp(ctx), leadId: lead.id, ownerId, dueOn: due, note: input.note }, tx);
      // The enquiry shows its nearest follow-up.
      if (!lead.nextFollowUpOn || lead.nextFollowUpOn > due) await repo.updateLead(lead.id, { nextFollowUpOn: due, updatedBy: ctx.user.id }, undefined, tx);
      await auditService.record(ctx, { action: 'create', entity: 'crm_task', entityId: created.id, summary: `Added a follow-up due ${input.dueOn}` }, tx);
      return created;
    });
    return (await presentTasks(ctx, [row], today))[0]!;
  },

  async completeTask(ctx: AuthedContext, id: string, input: { version: number; outcome: string }) {
    const today = todayIn(await timezone(ctx));
    const row = await prisma.$transaction(async (tx) => {
      const before = await repo.findTask(ctx.user.branchId, id, tx);
      if (!before) throw notFound('Follow-up');
      assertVersion('follow-up', before, input.version);
      if (before.status === 'DONE') throw businessRule('TASK_DONE', 'This follow-up is already done.');
      const after = await repo.updateTask(id, { status: 'DONE', outcome: input.outcome, completedAt: new Date(), completedBy: ctx.user.id, updatedBy: ctx.user.id }, input.version, tx);
      // A first call moves a new enquiry to contacted.
      if (before.lead.status === 'NEW') await repo.updateLead(before.leadId, { status: 'CONTACTED', updatedBy: ctx.user.id }, undefined, tx);
      await auditService.record(ctx, { action: 'update', entity: 'crm_task', entityId: id, summary: 'Recorded the outcome of a follow-up' }, tx);
      return after;
    });
    return (await presentTasks(ctx, [row], today))[0]!;
  },

  // ---- Campaigns -------------------------------------------------------------------------------

  async listCampaigns(ctx: AuthedContext, query: { page: number; pageSize: number; search?: string }) {
    const { rows, total } = await repo.listCampaigns(ctx.user.branchId, query);
    const counts = await repo.leadCounts(rows.map((r) => r.id));
    return toPage(rows.map((r) => toCampaign(r, counts.get(r.id) ?? 0)), total, query);
  },

  async createCampaign(ctx: AuthedContext, input: CampaignInput) {
    assertDates(input.startsOn, input.endsOn);
    const row = await prisma.$transaction(async (tx) => {
      const created = await repo.createCampaign(
        { ...scope(ctx), ...stamp(ctx), name: input.name, channel: input.channel, audience: input.audience, startsOn: dayDate(input.startsOn), endsOn: input.endsOn ? dayDate(input.endsOn) : null },
        tx,
      );
      await auditService.record(ctx, { action: 'create', entity: 'crm_campaign', entityId: created.id, summary: `Added campaign ${input.name}` }, tx);
      return created;
    });
    return toCampaign(row, 0);
  },

  async updateCampaign(ctx: AuthedContext, id: string, input: UpdateCampaignInput) {
    assertDates(input.startsOn, input.endsOn);
    const row = await prisma.$transaction(async (tx) => {
      const before = await campaignOrThrow(ctx, id, tx);
      assertVersion('campaign', before, input.version);
      const after = await repo.updateCampaign(
        id,
        {
          name: input.name,
          channel: input.channel,
          audience: input.audience,
          startsOn: dayDate(input.startsOn),
          endsOn: input.endsOn ? dayDate(input.endsOn) : null,
          isActive: input.isActive ?? before.isActive,
          updatedBy: ctx.user.id,
        },
        input.version,
        tx,
      );
      const changes = diffChanges(before, after, ['name', 'channel', 'audience', 'startsOn', 'endsOn', 'isActive'] as const);
      await auditService.record(ctx, { action: 'update', entity: 'crm_campaign', entityId: id, summary: `Updated campaign ${after.name}`, changes }, tx);
      return after;
    });
    const counts = await repo.leadCounts([id]);
    return toCampaign(row, counts.get(id) ?? 0);
  },

  // One message per open enquiry of the campaign, through the notifications outbox. With
  // messaging off they are stored as not sent (decision 0021).
  async sendCampaignMessage(ctx: AuthedContext, id: string, body: string) {
    const result = await prisma.$transaction(async (tx) => {
      const campaign = await campaignOrThrow(ctx, id, tx);
      if (campaign.channel !== 'SMS' && campaign.channel !== 'WHATSAPP') {
        throw businessRule('CHANNEL_NOT_MESSAGING', 'Only SMS and WhatsApp campaigns can send messages from here.');
      }
      const recipients = await repo.campaignRecipients(id, MAX_CAMPAIGN_RECIPIENTS, tx);
      if (recipients.length === 0) throw businessRule('NO_RECIPIENTS', 'No open enquiry is linked to this campaign yet.');
      let queued = 0;
      for (const r of recipients) {
        const messageId = await outboundService.queue(
          ctx,
          { channel: campaign.channel, recipient: r.phone, template: 'crm_campaign', body, patientId: r.patientId, entityType: 'crm_campaign', entityId: id },
          tx,
        );
        if (messageId) queued += 1;
      }
      const after = await repo.updateCampaign(id, { messagesQueued: { increment: queued }, lastSentAt: new Date(), updatedBy: ctx.user.id }, undefined, tx);
      await auditService.record(ctx, { action: 'create', entity: 'crm_campaign_message', entityId: id, summary: `Queued ${queued} ${campaign.channel} messages for campaign ${campaign.name}` }, tx);
      return { queued, after };
    });
    const counts = await repo.leadCounts([id]);
    return { queued: result.queued, messagingEnabled: messaging.enabled, campaign: toCampaign(result.after, counts.get(id) ?? 0) };
  },

  // ---- Referral sources ------------------------------------------------------------------------

  async listReferralSources(ctx: AuthedContext, query: ListReferralSourcesQuery) {
    const { rows, total } = await repo.listReferralSources(ctx.user.branchId, query);
    return toPage(rows.map(toReferralSource), total, query);
  },

  async createReferralSource(ctx: AuthedContext, input: ReferralSourceInput) {
    const row = await prisma.$transaction(async (tx) => {
      const same = await repo.findReferralSourceByName(ctx.user.branchId, input.name, tx);
      if (same) throw businessRule('DUPLICATE_SOURCE', `${same.name} is already on the list.`, { id: same.id });
      const created = await repo.createReferralSource({ ...scope(ctx), ...stamp(ctx), ...input }, tx);
      await auditService.record(ctx, { action: 'create', entity: 'crm_referral_source', entityId: created.id, summary: `Added referral source ${input.name}` }, tx);
      return created;
    });
    return toReferralSource(row);
  },

  async updateReferralSource(ctx: AuthedContext, id: string, input: UpdateReferralSourceInput) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await repo.findReferralSource(ctx.user.branchId, id, tx);
      if (!before) throw notFound('Referral source');
      assertVersion('referral source', before, input.version);
      const same = await repo.findReferralSourceByName(ctx.user.branchId, input.name, tx);
      if (same && same.id !== id) throw businessRule('DUPLICATE_SOURCE', `${same.name} is already on the list.`, { id: same.id });
      const after = await repo.updateReferralSource(
        id,
        { name: input.name, kind: input.kind, phone: input.phone, organisation: input.organisation, isActive: input.isActive ?? before.isActive, updatedBy: ctx.user.id },
        input.version,
        tx,
      );
      const changes = diffChanges(before, after, ['name', 'kind', 'organisation', 'isActive'] as const);
      await auditService.record(ctx, { action: 'update', entity: 'crm_referral_source', entityId: id, summary: `Updated referral source ${after.name}`, changes }, tx);
      return after;
    });
    return toReferralSource(row);
  },

  // Referred enquiries per source per month, in the hospital's time zone.
  async referralReport(ctx: AuthedContext, query: { from?: string; to?: string }) {
    const tz = await timezone(ctx);
    const thisMonth = todayIn(tz).slice(0, 7);
    const to = query.to ?? thisMonth;
    const from = query.from ?? shiftMonth(to, -5);
    if (from > to) throw businessRule('INVALID_DATES', 'The first month is after the last.');
    const months = monthsBetween(from, to);
    if (months.length > MAX_REPORT_MONTHS) throw businessRule('RANGE_TOO_LONG', `Choose at most ${MAX_REPORT_MONTHS} months.`);
    const start = zonedTime(tz, `${from}-01`);
    const end = dayRangeIn(tz, `${shiftMonth(to, 1)}-01`).start;
    const leads = await repo.referredLeads(ctx.user.branchId, start, end);
    const bySource = new Map<string, { source: { id: string; name: string; kind: CrmReferralSource['kind'] }; counts: number[] }>();
    const totals = months.map(() => 0);
    for (const lead of leads) {
      if (!lead.referralSource) continue;
      const index = months.indexOf(todayIn(tz, lead.createdAt).slice(0, 7));
      if (index < 0) continue;
      const entry = bySource.get(lead.referralSource.id) ?? { source: lead.referralSource, counts: months.map(() => 0) };
      entry.counts[index]! += 1;
      totals[index]! += 1;
      bySource.set(lead.referralSource.id, entry);
    }
    const rows = [...bySource.values()]
      .map((r) => ({ ...r, total: r.counts.reduce((a, b) => a + b, 0) }))
      .sort((a, b) => b.total - a.total || a.source.name.localeCompare(b.source.name));
    return { months, rows, totals };
  },

  // ---- Complaints ------------------------------------------------------------------------------

  async listComplaints(ctx: AuthedContext, query: ListComplaintsQuery) {
    const { rows, total } = await repo.listComplaints(ctx.user.branchId, query);
    if (query.patientId) await auditService.record(ctx, { action: 'read', entity: 'crm_complaint', patientId: query.patientId, summary: 'Viewed complaints of a patient' });
    return toPage(await presentComplaints(ctx, rows), total, query);
  },

  async getComplaint(ctx: AuthedContext, id: string) {
    const row = await complaintOrThrow(ctx, id);
    if (row.patientId) await auditService.record(ctx, { action: 'read', entity: 'crm_complaint', entityId: id, patientId: row.patientId, summary: 'Viewed a complaint' });
    return presentComplaint(ctx, row);
  },

  async createComplaint(ctx: AuthedContext, input: ComplaintInput) {
    const row = await prisma.$transaction(async (tx) => {
      if (input.patientId) await patientsService.brief(ctx, input.patientId, tx);
      await assertAssignee(ctx, input.assignedTo, tx);
      const now = new Date();
      const created = await repo.createComplaint({ ...scope(ctx), ...stamp(ctx), ...input, dueBy: complaintDueBy(now, input.severity) }, tx);
      await auditService.record(
        ctx,
        { action: 'create', entity: 'crm_complaint', entityId: created.id, patientId: input.patientId, summary: `Logged a ${input.severity} complaint (${input.category})` },
        tx,
      );
      return created;
    });
    return presentComplaint(ctx, row);
  },

  async updateComplaint(ctx: AuthedContext, id: string, input: UpdateComplaintInput) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await complaintOrThrow(ctx, id, tx);
      assertVersion('complaint', before, input.version);
      if (before.status === 'CLOSED') throw businessRule('COMPLAINT_CLOSED', 'This complaint is closed.');
      await assertAssignee(ctx, input.assignedTo, tx);
      const after = await repo.updateComplaint(
        id,
        {
          category: input.category,
          severity: input.severity,
          description: input.description,
          assignedTo: input.assignedTo,
          // A new severity moves the target, counted from logging.
          dueBy: input.severity !== before.severity ? complaintDueBy(before.createdAt, input.severity) : before.dueBy,
          updatedBy: ctx.user.id,
        },
        input.version,
        tx,
      );
      const changes = diffChanges(before, after, ['category', 'severity', 'description', 'assignedTo'] as const);
      await auditService.record(ctx, { action: 'update', entity: 'crm_complaint', entityId: id, patientId: before.patientId, summary: 'Updated a complaint', changes }, tx);
      return after;
    });
    return presentComplaint(ctx, row);
  },

  async changeComplaintStatus(ctx: AuthedContext, id: string, input: ComplaintStatusInput) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await complaintOrThrow(ctx, id, tx);
      assertVersion('complaint', before, input.version);
      if (!COMPLAINT_NEXT[before.status].includes(input.status)) {
        throw businessRule('INVALID_TRANSITION', `A complaint that is ${before.status.toLowerCase().replace('_', ' ')} cannot be moved to ${input.status.toLowerCase().replace('_', ' ')}.`);
      }
      if (input.status === 'RESOLVED' && !input.resolution) throw businessRule('RESOLUTION_REQUIRED', 'Write how the complaint was resolved.');
      const now = new Date();
      const data: Prisma.CrmComplaintUncheckedUpdateInput = { status: input.status, updatedBy: ctx.user.id };
      if (input.status === 'RESOLVED') Object.assign(data, { resolution: input.resolution, resolvedAt: now, resolvedBy: ctx.user.id });
      if (input.status === 'CLOSED') data.closedAt = now;
      // Reopened: the resolution stays on record but the clock runs again.
      if (input.status === 'IN_PROGRESS' && before.status === 'RESOLVED') Object.assign(data, { resolvedAt: null, resolvedBy: null });
      const after = await repo.updateComplaint(id, data, input.version, tx);
      await auditService.record(ctx, { action: 'update', entity: 'crm_complaint', entityId: id, patientId: before.patientId, summary: `Moved a complaint from ${before.status} to ${input.status}` }, tx);
      return after;
    });
    return presentComplaint(ctx, row);
  },

  // ---- Portal feedback -------------------------------------------------------------------------

  async listFeedback(ctx: AuthedContext, query: { page: number; pageSize: number }) {
    const source = feedbackSource();
    if (!source) return { ...toPage([], 0, query), available: false };
    const page = await source(ctx, query);
    const patientIds = page.data.map((f) => f.patientId).filter((p): p is string => p !== null);
    const patients = await patientsService.briefs(ctx, patientIds);
    if (patientIds.length > 0) {
      await auditService.recordMany(
        ctx,
        [...new Set(patientIds)].map((patientId) => ({ action: 'read' as const, entity: 'portal_feedback', patientId, summary: 'Viewed patient feedback' })),
      );
    }
    return {
      ...page,
      available: true,
      data: page.data.map((f) => {
        const p = f.patientId ? patients.get(f.patientId) : undefined;
        return {
          id: f.id,
          patient: f.patientId ? { id: f.patientId, mrn: p?.mrn ?? '', fullName: p?.fullName ?? 'Unknown patient' } : null,
          rating: f.rating,
          comment: f.comment,
          submittedAt: new Date(f.submittedAt),
        };
      }),
    };
  },
};
