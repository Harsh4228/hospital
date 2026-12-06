import { auditService, diffChanges } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { assertVersion, staleRecord } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { todayIn } from '../../common/time-zone.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { QualityCapa, QualityIndicator, QualityIndicatorValue } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { qualityRepository as repo, type AuditWithResponses, type ChecklistWithItems, type IncidentWithCapas } from './quality.repository.ts';
import {
  INCIDENT_STATUSES,
  SEVERITIES,
  type ConductAuditInput,
  type CreateCapaInput,
  type CreateChecklistInput,
  type CreateIndicatorInput,
  type IncidentStatus,
  type IndicatorValuesQuery,
  type ListAuditsQuery,
  type ListChecklistsQuery,
  type ListIncidentsQuery,
  type ListIndicatorsQuery,
  type RecordValueInput,
  type ReportIncidentInput,
  type UpdateChecklistInput,
  type UpdateIncidentInput,
  type UpdateIndicatorInput,
} from './quality.schemas.ts';

const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });
const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const dayDate = (day: string) => new Date(`${day}T00:00:00Z`);
const isoDay = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);
const isoMonth = (date: Date) => date.toISOString().slice(0, 7);
const monthDate = (month: string) => new Date(`${month}-01T00:00:00Z`);

async function today(ctx: AuthedContext) {
  const { timezone } = await settingsService.getHospitalSummary(ctx.user.hospitalId);
  return todayIn(timezone);
}

// ---- Rules -------------------------------------------------------------------------------------

// The rate of an indicator for a month: numerator / denominator x multiplier, to 2 places.
export function indicatorRate(numerator: number, denominator: number, multiplier: number): number | null {
  if (denominator === 0) return null;
  return Math.round((numerator / denominator) * multiplier * 100) / 100;
}

export type TargetStatus = 'MET' | 'NOT_MET' | 'NO_DATA';

export function targetStatus(rate: number | null, target: number, direction: QualityIndicator['direction']): TargetStatus {
  if (rate === null) return 'NO_DATA';
  return (direction === 'HIGHER_BETTER' ? rate >= target : rate <= target) ? 'MET' : 'NOT_MET';
}

// Compliance of an audit: yes / (yes + no) x 100. Not-applicable items are left out.
export function compliance(results: readonly ('YES' | 'NO' | 'NOT_APPLICABLE')[]) {
  const compliant = results.filter((r) => r === 'YES').length;
  const applicable = results.filter((r) => r !== 'NOT_APPLICABLE').length;
  return { compliant, applicable, pct: applicable === 0 ? null : Math.round((compliant / applicable) * 10_000) / 100 };
}

// Incidents only move forward: reported, under review, root cause analysis, closed.
export function canMove(from: IncidentStatus, to: IncidentStatus) {
  return INCIDENT_STATUSES.indexOf(to) > INCIDENT_STATUSES.indexOf(from);
}

// ---- Shapes ------------------------------------------------------------------------------------

function toCapa(c: QualityCapa, day: string, names: Map<string, string>) {
  return {
    id: c.id,
    action: c.action,
    owner: c.owner,
    dueOn: isoDay(c.dueOn)!,
    done: c.doneAt !== null,
    doneAt: c.doneAt,
    doneByName: c.doneBy ? (names.get(c.doneBy) ?? null) : null,
    overdue: c.doneAt === null && isoDay(c.dueOn)! < day,
    version: c.version,
  };
}

type PatientRef = { id: string; mrn: string; fullName: string };

function toIncident(i: IncidentWithCapas, patient: PatientRef | null, names: Map<string, string>, day: string) {
  return {
    id: i.id,
    incidentNumber: i.incidentNumber,
    type: i.type,
    severity: i.severity,
    occurredAt: i.occurredAt,
    location: i.location,
    patient,
    description: i.description,
    anonymous: i.isAnonymous,
    reportedByName: i.isAnonymous || !i.reportedBy ? null : (names.get(i.reportedBy) ?? null),
    status: i.status,
    rcaNotes: i.rcaNotes,
    closedAt: i.closedAt,
    closureNote: i.closureNote,
    capas: i.capas.map((c) => toCapa(c, day, names)),
    createdAt: i.createdAt,
    version: i.version,
  };
}

async function presentIncidents(ctx: AuthedContext, rows: IncidentWithCapas[]) {
  const day = await today(ctx);
  const patients = await patientsService.briefs(ctx, rows.flatMap((r) => (r.patientId ? [r.patientId] : [])));
  const names = await usersService.names(ctx, rows.flatMap((r) => [r.isAnonymous ? null : r.reportedBy, ...r.capas.map((c) => c.doneBy)]));
  return rows.map((r) => {
    const p = r.patientId ? patients.get(r.patientId) : undefined;
    const patient = r.patientId ? (p ? { id: p.id, mrn: p.mrn, fullName: p.fullName } : { id: r.patientId, mrn: '', fullName: 'Unknown patient' }) : null;
    return toIncident(r, patient, names, day);
  });
}

const presentIncident = async (ctx: AuthedContext, row: IncidentWithCapas) => (await presentIncidents(ctx, [row]))[0]!;

function toValue(v: QualityIndicatorValue, ind: QualityIndicator) {
  const rate = v.rate === null ? null : Number(v.rate);
  return {
    id: v.id,
    month: isoMonth(v.month),
    numerator: v.numerator,
    denominator: v.denominator,
    rate,
    status: targetStatus(rate, Number(ind.target), ind.direction),
    note: v.note,
    version: v.version,
  };
}

function toIndicator(i: QualityIndicator & { values?: QualityIndicatorValue[] }) {
  const latest = i.values?.[0];
  return {
    id: i.id,
    code: i.code,
    name: i.name,
    numeratorDefinition: i.numeratorDefinition,
    denominatorDefinition: i.denominatorDefinition,
    multiplier: i.multiplier,
    unit: i.unit,
    target: Number(i.target),
    direction: i.direction,
    frequency: 'MONTHLY' as const,
    isActive: i.isActive,
    latest: latest ? toValue(latest, i) : null,
    version: i.version,
  };
}

function toChecklist(c: ChecklistWithItems) {
  return {
    id: c.id,
    name: c.name,
    description: c.description,
    isActive: c.isActive,
    items: c.items.map((it) => ({ id: it.id, position: it.position, text: it.text })),
    version: c.version,
  };
}

function toAudit(a: AuditWithResponses, departments: Map<string, string>, names: Map<string, string>) {
  return {
    id: a.id,
    checklistId: a.checklistId,
    checklistName: a.checklistName,
    department: { id: a.departmentId, name: departments.get(a.departmentId) ?? null },
    auditDate: isoDay(a.auditDate)!,
    auditedByName: names.get(a.auditedBy) ?? null,
    compliantCount: a.compliantCount,
    applicableCount: a.applicableCount,
    compliancePct: a.compliancePct === null ? null : Number(a.compliancePct),
    note: a.note,
    responses: a.responses.map((r) => ({ position: r.position, itemText: r.itemText, result: r.result, note: r.note })),
    createdAt: a.createdAt,
  };
}

async function presentAudits(ctx: AuthedContext, rows: AuditWithResponses[]) {
  const departments = await settingsService.departmentNames(ctx, rows.map((r) => r.departmentId));
  const names = await usersService.names(ctx, rows.map((r) => r.auditedBy));
  return rows.map((r) => toAudit(r, departments, names));
}

async function incidentOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findIncident(ctx.user.branchId, id, db);
  if (!row) throw notFound('Incident');
  return row;
}

async function indicatorOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findIndicator(ctx.user.branchId, id, db);
  if (!row) throw notFound('Quality indicator');
  return row;
}

async function checklistOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findChecklist(ctx.user.branchId, id, db);
  if (!row) throw notFound('Checklist');
  return row;
}

const STATUS_WORDS: Record<IncidentStatus, string> = { REPORTED: 'reported', UNDER_REVIEW: 'under review', RCA: 'root cause analysis', CLOSED: 'closed' };

export const qualityService = {
  // ---- Incidents -------------------------------------------------------------------------------

  // Any staff member may report. An anonymous report stores no reporter anywhere: not on the
  // row, not in created_by, not in the audit log.
  async reportIncident(ctx: AuthedContext, input: ReportIncidentInput) {
    if (input.occurredAt > new Date(Date.now() + 5 * 60_000)) throw businessRule('INVALID_DATE', 'The incident time is in the future.');
    const patient = input.patientId ? await patientsService.brief(ctx, input.patientId) : null;
    const anonymous = input.anonymous;
    const row = await prisma.$transaction(async (tx) => {
      const incidentNumber = await settingsService.nextId(ctx, 'quality_incident', tx);
      const created = await repo.createIncident(
        {
          ...scope(ctx),
          incidentNumber,
          type: input.type,
          severity: input.severity,
          occurredAt: input.occurredAt,
          location: input.location,
          patientId: patient?.id ?? null,
          description: input.description,
          isAnonymous: anonymous,
          reportedBy: anonymous ? null : ctx.user.id,
          createdBy: anonymous ? null : ctx.user.id,
          updatedBy: anonymous ? null : ctx.user.id,
        },
        tx,
      );
      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'quality_incident',
          entityId: created.id,
          patientId: patient?.id ?? null,
          summary: `Reported incident ${incidentNumber}${anonymous ? ' (anonymous)' : ''}`,
          ...(anonymous ? { actor: { id: null, name: null, hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId } } : {}),
        },
        tx,
      );
      return created;
    });
    return { id: row.id, incidentNumber: row.incidentNumber, status: row.status, anonymous: row.isAnonymous };
  },

  async listIncidents(ctx: AuthedContext, query: ListIncidentsQuery) {
    const { rows, total } = await repo.listIncidents(ctx.user.branchId, query);
    const withPatient = rows.filter((r) => r.patientId);
    await auditService.recordMany(
      ctx,
      withPatient.map((r) => ({ action: 'read' as const, entity: 'quality_incident', entityId: r.id, patientId: r.patientId, summary: `Listed incident ${r.incidentNumber}` })),
    );
    return toPage(await presentIncidents(ctx, rows), total, query);
  },

  async getIncident(ctx: AuthedContext, id: string) {
    const row = await incidentOrThrow(ctx, id);
    const incident = await presentIncident(ctx, row);
    await auditService.record(ctx, { action: 'read', entity: 'quality_incident', entityId: id, patientId: row.patientId, summary: `Viewed incident ${row.incidentNumber}` });
    return incident;
  },

  // Moves the incident on and/or saves RCA notes. Closing needs RCA notes and every CAPA done.
  async updateIncident(ctx: AuthedContext, id: string, input: UpdateIncidentInput) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await incidentOrThrow(ctx, id, tx);
      assertVersion('incident', before, input.version);
      if (before.status === 'CLOSED') throw businessRule('INCIDENT_CLOSED', 'This incident is closed.');
      const status = input.status ?? before.status;
      if (status !== before.status && !canMove(before.status, status)) {
        throw businessRule('INVALID_STATUS', `An incident ${STATUS_WORDS[before.status]} cannot go back to ${STATUS_WORDS[status]}.`);
      }
      const rcaNotes = input.rcaNotes !== undefined ? input.rcaNotes : before.rcaNotes;
      if (status === 'CLOSED') {
        if (!rcaNotes) throw businessRule('RCA_REQUIRED', 'Write the root cause analysis before closing.');
        const open = before.capas.filter((c) => c.doneAt === null).length;
        if (open > 0) throw businessRule('CAPA_OPEN', `${open} corrective action(s) are not done yet.`);
      }
      const closing = status === 'CLOSED';
      const after = await repo.updateIncident(
        id,
        {
          status,
          rcaNotes,
          closureNote: input.closureNote !== undefined ? input.closureNote : before.closureNote,
          ...(closing ? { closedAt: new Date(), closedBy: ctx.user.id } : {}),
          updatedBy: ctx.user.id,
        },
        input.version,
        tx,
      );
      const changes = diffChanges(before, after, ['status', 'rcaNotes', 'closureNote']);
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'quality_incident',
          entityId: id,
          patientId: before.patientId,
          summary: status !== before.status ? `Incident ${before.incidentNumber} moved to ${STATUS_WORDS[status]}` : `Updated incident ${before.incidentNumber}`,
          changes,
        },
        tx,
      );
      return after;
    });
    return presentIncident(ctx, row);
  },

  async addCapa(ctx: AuthedContext, incidentId: string, input: CreateCapaInput) {
    const row = await prisma.$transaction(async (tx) => {
      const incident = await incidentOrThrow(ctx, incidentId, tx);
      if (incident.status === 'CLOSED') throw businessRule('INCIDENT_CLOSED', 'This incident is closed.');
      await repo.createCapa({ ...scope(ctx), ...stamp(ctx), incidentId, action: input.action, owner: input.owner, dueOn: dayDate(input.dueOn) }, tx);
      await auditService.record(
        ctx,
        { action: 'create', entity: 'quality_capa', entityId: incidentId, patientId: incident.patientId, summary: `Added corrective action to ${incident.incidentNumber}: ${input.action}` },
        tx,
      );
      return incidentOrThrow(ctx, incidentId, tx);
    });
    return presentIncident(ctx, row);
  },

  async setCapaDone(ctx: AuthedContext, incidentId: string, capaId: string, version: number, done: boolean) {
    const row = await prisma.$transaction(async (tx) => {
      const incident = await incidentOrThrow(ctx, incidentId, tx);
      if (incident.status === 'CLOSED') throw businessRule('INCIDENT_CLOSED', 'This incident is closed.');
      const before = await repo.findCapa(incidentId, capaId, tx);
      if (!before) throw notFound('Corrective action');
      assertVersion('corrective action', before, version);
      await repo.updateCapa(capaId, done ? { doneAt: new Date(), doneBy: ctx.user.id, updatedBy: ctx.user.id } : { doneAt: null, doneBy: null, updatedBy: ctx.user.id }, version, tx);
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'quality_capa',
          entityId: capaId,
          patientId: incident.patientId,
          summary: `${done ? 'Marked done' : 'Reopened'} corrective action on ${incident.incidentNumber}: ${before.action}`,
          changes: { done: { from: before.doneAt !== null, to: done } },
        },
        tx,
      );
      const after = await repo.findIncident(ctx.user.branchId, incidentId, tx);
      if (!after) throw staleRecord('incident');
      return after;
    });
    return presentIncident(ctx, row);
  },

  // ---- Indicators ------------------------------------------------------------------------------

  async listIndicators(ctx: AuthedContext, query: ListIndicatorsQuery) {
    const { rows, total } = await repo.listIndicators(ctx.user.branchId, query);
    return toPage(rows.map(toIndicator), total, query);
  },

  async getIndicator(ctx: AuthedContext, id: string) {
    return toIndicator(await indicatorOrThrow(ctx, id));
  },

  async createIndicator(ctx: AuthedContext, input: CreateIndicatorInput) {
    const row = await prisma.$transaction(async (tx) => {
      if (await repo.findIndicatorByCode(ctx.user.branchId, input.code, tx)) throw businessRule('DUPLICATE_CODE', `An indicator with code ${input.code} already exists.`);
      const created = await repo.createIndicator({ ...scope(ctx), ...stamp(ctx), ...input }, tx);
      await auditService.record(ctx, { action: 'create', entity: 'quality_indicator', entityId: created.id, summary: `Added quality indicator ${input.code} ${input.name}` }, tx);
      return created;
    });
    return toIndicator(row);
  },

  async updateIndicator(ctx: AuthedContext, id: string, input: UpdateIndicatorInput) {
    const { version, ...fields } = input;
    const row = await prisma.$transaction(async (tx) => {
      const before = await indicatorOrThrow(ctx, id, tx);
      assertVersion('quality indicator', before, version);
      if (fields.code !== before.code) {
        const same = await repo.findIndicatorByCode(ctx.user.branchId, fields.code, tx);
        if (same) throw businessRule('DUPLICATE_CODE', `An indicator with code ${fields.code} already exists.`);
      }
      const after = await repo.updateIndicator(id, { ...fields, updatedBy: ctx.user.id }, version, tx);
      const changes = diffChanges(
        { ...before, target: Number(before.target) },
        { ...after, target: Number(after.target) },
        ['code', 'name', 'numeratorDefinition', 'denominatorDefinition', 'multiplier', 'unit', 'target', 'direction', 'isActive'],
      );
      await auditService.record(ctx, { action: 'update', entity: 'quality_indicator', entityId: id, summary: `Updated quality indicator ${after.code}`, changes }, tx);
      return after;
    });
    return toIndicator(row);
  },

  // Monthly values with the rate and whether the target was met, oldest first, for the trend.
  async indicatorValues(ctx: AuthedContext, id: string, query: IndicatorValuesQuery) {
    const ind = await indicatorOrThrow(ctx, id);
    const rows = await repo.listValues(id, query.from ? monthDate(query.from) : undefined, query.to ? monthDate(query.to) : undefined);
    return { indicator: toIndicator(ind), values: rows.map((v) => toValue(v, ind)) };
  },

  // Enters a month's value, or corrects it (with the version it loaded).
  async recordValue(ctx: AuthedContext, id: string, input: RecordValueInput) {
    const day = await today(ctx);
    if (input.month > day.slice(0, 7)) throw businessRule('INVALID_MONTH', 'That month has not started yet.');
    const row = await prisma.$transaction(async (tx) => {
      const ind = await indicatorOrThrow(ctx, id, tx);
      const month = monthDate(input.month);
      const rate = indicatorRate(input.numerator, input.denominator, ind.multiplier);
      const existing = await repo.findValue(id, month, tx);
      const data = { numerator: input.numerator, denominator: input.denominator, rate, note: input.note, updatedBy: ctx.user.id };
      let saved: QualityIndicatorValue;
      if (existing) {
        if (input.version === undefined) throw businessRule('VALUE_EXISTS', `A value for ${input.month} is already entered. Reload and edit it.`);
        assertVersion('indicator value', existing, input.version);
        saved = await repo.updateValue(existing.id, data, input.version, tx);
      } else {
        saved = await repo.createValue({ ...scope(ctx), ...stamp(ctx), ...data, indicatorId: id, month }, tx);
      }
      await auditService.record(
        ctx,
        {
          action: existing ? 'update' : 'create',
          entity: 'quality_indicator_value',
          entityId: saved.id,
          summary: `${ind.code} ${input.month}: ${input.numerator}/${input.denominator}`,
          changes: existing ? diffChanges(existing, saved, ['numerator', 'denominator', 'note']) : null,
        },
        tx,
      );
      return { saved, ind };
    });
    return toValue(row.saved, row.ind);
  },

  // ---- Checklists ------------------------------------------------------------------------------

  async listChecklists(ctx: AuthedContext, query: ListChecklistsQuery) {
    const { rows, total } = await repo.listChecklists(ctx.user.branchId, query);
    return toPage(rows.map(toChecklist), total, query);
  },

  async getChecklist(ctx: AuthedContext, id: string) {
    return toChecklist(await checklistOrThrow(ctx, id));
  },

  async createChecklist(ctx: AuthedContext, input: CreateChecklistInput) {
    const row = await prisma.$transaction(async (tx) => {
      if (await repo.findChecklistByName(ctx.user.branchId, input.name, tx)) throw businessRule('DUPLICATE_NAME', `A checklist named ${input.name} already exists.`);
      const created = await repo.createChecklist(
        { ...scope(ctx), ...stamp(ctx), name: input.name, description: input.description, items: { create: input.items.map((text, position) => ({ text, position })) } },
        tx,
      );
      await auditService.record(ctx, { action: 'create', entity: 'quality_checklist', entityId: created.id, summary: `Added checklist ${input.name} (${input.items.length} items)` }, tx);
      return created;
    });
    return toChecklist(row);
  },

  async updateChecklist(ctx: AuthedContext, id: string, input: UpdateChecklistInput) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await checklistOrThrow(ctx, id, tx);
      assertVersion('checklist', before, input.version);
      if (input.name.toLowerCase() !== before.name.toLowerCase()) {
        const same = await repo.findChecklistByName(ctx.user.branchId, input.name, tx);
        if (same) throw businessRule('DUPLICATE_NAME', `A checklist named ${input.name} already exists.`);
      }
      const after = await repo.updateChecklist(id, { name: input.name, description: input.description, isActive: input.isActive, updatedBy: ctx.user.id }, input.items, input.version, tx);
      const changes = diffChanges(
        { ...before, items: before.items.map((i) => i.text) } as Record<string, unknown>,
        { ...after, items: after.items.map((i) => i.text) } as Record<string, unknown>,
        ['name', 'description', 'isActive', 'items'],
      );
      await auditService.record(ctx, { action: 'update', entity: 'quality_checklist', entityId: id, summary: `Updated checklist ${after.name}`, changes }, tx);
      return after;
    });
    return toChecklist(row);
  },

  // ---- Audits ----------------------------------------------------------------------------------

  async listAudits(ctx: AuthedContext, query: ListAuditsQuery) {
    const range = { gte: query.from ? dayDate(query.from) : undefined, lte: query.to ? dayDate(query.to) : undefined };
    const { rows, total } = await repo.listAudits(ctx.user.branchId, query, range);
    return toPage(await presentAudits(ctx, rows), total, query);
  },

  async getAudit(ctx: AuthedContext, id: string) {
    const row = await repo.findAudit(ctx.user.branchId, id);
    if (!row) throw notFound('Audit');
    return (await presentAudits(ctx, [row]))[0]!;
  },

  // Records an audit: one answer for every item of the checklist. The item text is copied.
  async conductAudit(ctx: AuthedContext, input: ConductAuditInput) {
    const day = await today(ctx);
    if (input.auditDate > day) throw businessRule('INVALID_DATE', 'The audit date is in the future.');
    const department = await settingsService.getDepartment(ctx, input.departmentId);
    if (!department) throw notFound('Department');
    const row = await prisma.$transaction(async (tx) => {
      const checklist = await checklistOrThrow(ctx, input.checklistId, tx);
      if (!checklist.isActive) throw businessRule('CHECKLIST_INACTIVE', 'This checklist is no longer in use.');
      const answers = new Map(input.responses.map((r) => [r.itemId, r]));
      if (answers.size !== input.responses.length) throw businessRule('INVALID_RESPONSES', 'Each item can be answered once.');
      const missing = checklist.items.filter((it) => !answers.has(it.id));
      if (missing.length > 0 || answers.size !== checklist.items.length) throw businessRule('INVALID_RESPONSES', 'Answer every item of the checklist, and only those.');
      const responses = checklist.items.map((it) => ({ position: it.position, itemText: it.text, result: answers.get(it.id)!.result, note: answers.get(it.id)!.note }));
      const score = compliance(responses.map((r) => r.result));
      const created = await repo.createAudit(
        {
          ...scope(ctx),
          ...stamp(ctx),
          checklistId: checklist.id,
          checklistName: checklist.name,
          departmentId: input.departmentId,
          auditDate: dayDate(input.auditDate),
          auditedBy: ctx.user.id,
          compliantCount: score.compliant,
          applicableCount: score.applicable,
          compliancePct: score.pct,
          note: input.note,
          responses: { create: responses },
        },
        tx,
      );
      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'quality_audit',
          entityId: created.id,
          summary: `${checklist.name} audit, ${input.auditDate}: ${score.pct === null ? 'no applicable items' : `${score.pct}% compliant`}`,
        },
        tx,
      );
      return created;
    });
    return (await presentAudits(ctx, [row]))[0]!;
  },

  // ---- Dashboard -------------------------------------------------------------------------------

  async dashboard(ctx: AuthedContext) {
    const day = await today(ctx);
    const [bySeverity, overdue, indicators] = await Promise.all([
      repo.openIncidentsBySeverity(ctx.user.branchId),
      repo.overdueCapas(ctx.user.branchId, dayDate(day)),
      repo.activeIndicatorsWithLatest(ctx.user.branchId),
    ]);
    const counts = new Map(bySeverity.map((g) => [g.severity, g._count._all]));
    const shaped = indicators.map(toIndicator);
    return {
      openIncidents: SEVERITIES.map((severity) => ({ severity, count: counts.get(severity) ?? 0 })),
      openIncidentsTotal: [...counts.values()].reduce((s, n) => s + n, 0),
      overdueCapas: overdue.map((c) => ({
        id: c.id,
        incidentId: c.incident.id,
        incidentNumber: c.incident.incidentNumber,
        action: c.action,
        owner: c.owner,
        dueOn: isoDay(c.dueOn)!,
      })),
      indicatorsOffTarget: shaped.filter((i) => i.latest?.status === 'NOT_MET'),
    };
  },
};
