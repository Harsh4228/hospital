import { auditService } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { HousekeepingRequest } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { bedsService } from '../beds/index.ts';
import { staffService } from '../staff/index.ts';
import { housekeepingRepository as repo } from './housekeeping.repository.ts';
import {
  CLEANING_TYPES,
  DEFAULT_CHECKLISTS,
  type ChecklistInput,
  type CleaningType,
  type CreateRequestInput,
  type DoneInput,
  type HousekeepingStatusValue,
  type ListRequestsQuery,
} from './housekeeping.schemas.ts';

const MINUTE = 60_000;
const DAY = 86_400_000;
const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });

export const TYPE_WORDS: Record<CleaningType, string> = { ROUTINE: 'routine clean', DISCHARGE: 'discharge (terminal) clean', SPILL: 'spill clean', ISOLATION: 'isolation clean' };

type ChecklistItem = { item: string; done: boolean };
const asChecklist = (value: unknown): ChecklistItem[] => (Array.isArray(value) ? (value as ChecklistItem[]) : []);
const asItems = (value: unknown): string[] => (Array.isArray(value) ? (value as string[]) : []);

// Minutes from the request to its verification, or null while it is still open.
export function turnaroundMinutes(r: Pick<HousekeepingRequest, 'createdAt' | 'verifiedAt'>) {
  return r.verifiedAt ? Math.round((r.verifiedAt.getTime() - r.createdAt.getTime()) / MINUTE) : null;
}

// Which status a move may start from.
const FROM: Record<'assign' | 'start' | 'done' | 'verify' | 'cancel', HousekeepingStatusValue[]> = {
  assign: ['OPEN', 'ASSIGNED'],
  start: ['ASSIGNED'],
  done: ['IN_PROGRESS'],
  verify: ['DONE'],
  cancel: ['OPEN', 'ASSIGNED', 'IN_PROGRESS'],
};

function assertFrom(row: HousekeepingRequest, move: keyof typeof FROM, message: string) {
  if (!FROM[move].includes(row.status)) throw businessRule('INVALID_STATUS', message, { status: row.status });
}

async function present(ctx: AuthedContext, rows: HousekeepingRequest[]) {
  const staffNames = await staffService.names(ctx, rows.flatMap((r) => (r.assignedStaffId ? [r.assignedStaffId] : [])));
  const userNames = await usersService.names(ctx, rows.flatMap((r) => [r.createdBy, r.verifiedBy]));
  return rows.map((r) => ({
    id: r.id,
    cleaningType: r.cleaningType,
    priority: r.priority,
    status: r.status,
    bed: r.bedId ? { id: r.bedId, code: r.bedCode ?? '' } : null,
    area: r.area,
    note: r.note,
    admissionId: r.admissionId,
    checklist: asChecklist(r.checklist),
    assignedStaff: r.assignedStaffId ? { id: r.assignedStaffId, name: staffNames.get(r.assignedStaffId) ?? null } : null,
    assignedAt: r.assignedAt,
    startedAt: r.startedAt,
    doneAt: r.doneAt,
    doneNote: r.doneNote,
    verifiedAt: r.verifiedAt,
    verifiedByName: r.verifiedBy ? (userNames.get(r.verifiedBy) ?? null) : null,
    cancelledAt: r.cancelledAt,
    cancelReason: r.cancelReason,
    requestedByName: r.createdBy ? (userNames.get(r.createdBy) ?? null) : null,
    createdAt: r.createdAt,
    turnaroundMinutes: turnaroundMinutes(r),
    version: r.version,
  }));
}

async function presentOne(ctx: AuthedContext, row: HousekeepingRequest) {
  return (await present(ctx, [row]))[0]!;
}

async function requestOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findRequest(ctx.user.branchId, id, db);
  if (!row) throw notFound('Cleaning request');
  return row;
}

async function checklistItems(ctx: AuthedContext, type: CleaningType, db: Db = prisma) {
  const template = await repo.findTemplate(ctx.user.branchId, type, db);
  const items = template ? asItems(template.items) : [];
  return items.length > 0 ? items : DEFAULT_CHECKLISTS[type];
}

export const housekeepingService = {
  // ---- Requests --------------------------------------------------------------------------------

  async listRequests(ctx: AuthedContext, query: ListRequestsQuery) {
    const { rows, total } = await repo.listRequests(ctx.user.branchId, query);
    return toPage(await present(ctx, rows), total, query);
  },

  async getRequest(ctx: AuthedContext, id: string) {
    return presentOne(ctx, await requestOrThrow(ctx, id));
  },

  // Raises a cleaning request for a bed or a free-text area. A bed has one request on the board at
  // a time: a second ask for the same bed is refused with the one already open.
  async createRequest(ctx: AuthedContext, input: CreateRequestInput, db?: Db, admissionId: string | null = null) {
    const run = async (tx: Db) => {
      let bedCode: string | null = null;
      let area = input.area ?? '';
      if (input.bedId) {
        const bed = (await bedsService.bedsBriefs(ctx.user.branchId, [input.bedId])).get(input.bedId);
        if (!bed) throw notFound('Bed');
        const open = await repo.findActiveForBed(ctx.user.branchId, input.bedId, tx);
        if (open) throw businessRule('ALREADY_REQUESTED', `Bed ${bed.code} already has a cleaning request on the board.`, { requestId: open.id });
        bedCode = bed.code;
        area = bed.wardName;
      }
      const items = await checklistItems(ctx, input.cleaningType, tx);
      const created = await repo.createRequest(
        {
          ...scope(ctx),
          ...stamp(ctx),
          cleaningType: input.cleaningType,
          priority: input.priority,
          bedId: input.bedId,
          bedCode,
          area,
          note: input.note,
          admissionId,
          checklist: items.map((item) => ({ item, done: false })),
        },
        tx,
      );
      await auditService.record(
        ctx,
        { action: 'create', entity: 'housekeeping_request', entityId: created.id, summary: `Requested ${TYPE_WORDS[input.cleaningType]} of ${bedCode ? `bed ${bedCode}` : area}` },
        tx,
      );
      return created;
    };
    const row = db ? await run(db) : await prisma.$transaction(run);
    return presentOne(ctx, row);
  },

  // Called from the bed-released event, inside IPD's discharge or transfer transaction. Skips the
  // bed when it already has a request on the board.
  async requestDischargeClean(ctx: AuthedContext, input: { bedId: string; admissionId: string }, tx: Db) {
    const open = await repo.findActiveForBed(ctx.user.branchId, input.bedId, tx);
    if (open) return null;
    return housekeepingService.createRequest(ctx, { bedId: input.bedId, area: null, cleaningType: 'DISCHARGE', priority: 'URGENT', note: null }, tx, input.admissionId);
  },

  async assign(ctx: AuthedContext, id: string, version: number, staffId: string) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await requestOrThrow(ctx, id, tx);
      assertVersion('cleaning request', before, version);
      assertFrom(before, 'assign', 'Only an open or assigned request can be (re)assigned.');
      const name = (await staffService.names(ctx, [staffId])).get(staffId);
      if (!name) throw notFound('Staff member');
      const after = await repo.updateRequest(id, { status: 'ASSIGNED', assignedStaffId: staffId, assignedAt: new Date(), updatedBy: ctx.user.id }, version, tx);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'housekeeping_request', entityId: id, summary: `Assigned cleaning request to ${name}`, changes: { assignedStaffId: { from: before.assignedStaffId, to: staffId } } },
        tx,
      );
      return after;
    });
    return presentOne(ctx, row);
  },

  async start(ctx: AuthedContext, id: string, version: number) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await requestOrThrow(ctx, id, tx);
      assertVersion('cleaning request', before, version);
      assertFrom(before, 'start', 'Assign the request to someone before starting it.');
      const after = await repo.updateRequest(id, { status: 'IN_PROGRESS', startedAt: new Date(), updatedBy: ctx.user.id }, version, tx);
      await auditService.record(ctx, { action: 'update', entity: 'housekeeping_request', entityId: id, summary: 'Started cleaning', changes: { status: { from: before.status, to: 'IN_PROGRESS' } } }, tx);
      return after;
    });
    return presentOne(ctx, row);
  },

  // Marks the cleaning done. Every checklist item must be ticked.
  async markDone(ctx: AuthedContext, id: string, input: DoneInput) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await requestOrThrow(ctx, id, tx);
      assertVersion('cleaning request', before, input.version);
      assertFrom(before, 'done', 'Start the cleaning before marking it done.');
      const ticked = new Set(input.checked);
      const checklist = asChecklist(before.checklist).map((c) => ({ item: c.item, done: ticked.has(c.item) }));
      const missing = checklist.filter((c) => !c.done).map((c) => c.item);
      if (missing.length > 0) throw businessRule('CHECKLIST_INCOMPLETE', `Tick every checklist item first: ${missing.join(', ')}.`, { missing });
      const after = await repo.updateRequest(id, { status: 'DONE', checklist, doneAt: new Date(), doneNote: input.note, updatedBy: ctx.user.id }, input.version, tx);
      await auditService.record(ctx, { action: 'update', entity: 'housekeeping_request', entityId: id, summary: 'Marked cleaning done', changes: { status: { from: before.status, to: 'DONE' } } }, tx);
      return after;
    });
    return presentOne(ctx, row);
  },

  // A supervisor checks the work. A bed still marked cleaning goes back to free.
  async verify(ctx: AuthedContext, id: string, version: number) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await requestOrThrow(ctx, id, tx);
      assertVersion('cleaning request', before, version);
      assertFrom(before, 'verify', 'Only a cleaning marked done can be verified.');
      const after = await repo.updateRequest(id, { status: 'VERIFIED', verifiedAt: new Date(), verifiedBy: ctx.user.id, updatedBy: ctx.user.id }, version, tx);
      await auditService.record(ctx, { action: 'update', entity: 'housekeeping_request', entityId: id, summary: 'Verified cleaning', changes: { status: { from: before.status, to: 'VERIFIED' } } }, tx);
      return after;
    });
    let bedFreed = false;
    if (row.bedId) {
      // bedsService.updateStatus runs its own write (and audit), so it follows the commit. Only a
      // bed still under cleaning is freed: one taken or reserved meanwhile is left as it is.
      const bed = (await bedsService.bedsBriefs(ctx.user.branchId, [row.bedId])).get(row.bedId);
      if (bed?.status === 'CLEANING') {
        try {
          await bedsService.updateStatus(ctx, row.bedId, { status: 'FREE', notes: null });
          bedFreed = true;
        } catch {
          bedFreed = false;
        }
      }
    }
    return { ...(await presentOne(ctx, row)), bedFreed };
  },

  async cancel(ctx: AuthedContext, id: string, version: number, reason: string) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await requestOrThrow(ctx, id, tx);
      assertVersion('cleaning request', before, version);
      assertFrom(before, 'cancel', 'A cleaning already done cannot be cancelled.');
      const after = await repo.updateRequest(id, { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason, updatedBy: ctx.user.id }, version, tx);
      await auditService.record(ctx, { action: 'update', entity: 'housekeeping_request', entityId: id, summary: `Cancelled cleaning request: ${reason}`, changes: { status: { from: before.status, to: 'CANCELLED' } } }, tx);
      return after;
    });
    return presentOne(ctx, row);
  },

  // ---- Board -----------------------------------------------------------------------------------

  // Requests on the board grouped by area, with counts and the turnaround of the last 7 days.
  async board(ctx: AuthedContext) {
    const now = new Date();
    const [active, verified] = await Promise.all([repo.listActive(ctx.user.branchId), repo.listVerifiedSince(ctx.user.branchId, new Date(now.getTime() - 7 * DAY))]);
    const requests = await present(ctx, active);
    const byArea = new Map<string, typeof requests>();
    for (const r of requests) {
      const list = byArea.get(r.area) ?? [];
      list.push(r);
      byArea.set(r.area, list);
    }
    const minutes = verified.map((v) => turnaroundMinutes(v)!).filter((m) => m >= 0);
    const count = (s: HousekeepingStatusValue) => active.filter((r) => r.status === s).length;
    return {
      areas: [...byArea.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([area, list]) => ({ area, requests: list.map((r) => ({ ...r, waitingMinutes: Math.round((now.getTime() - new Date(r.createdAt).getTime()) / MINUTE) })) })),
      counts: { open: count('OPEN'), assigned: count('ASSIGNED'), inProgress: count('IN_PROGRESS'), done: count('DONE') },
      turnaround: {
        verifiedLast7Days: minutes.length,
        averageMinutes: minutes.length > 0 ? Math.round(minutes.reduce((a, b) => a + b, 0) / minutes.length) : null,
      },
    };
  },

  // ---- Checklist templates ---------------------------------------------------------------------

  async listChecklists(ctx: AuthedContext) {
    const rows = await repo.listTemplates(ctx.user.branchId);
    return CLEANING_TYPES.map((type) => {
      const row = rows.find((r) => r.cleaningType === type);
      const items = row ? asItems(row.items) : [];
      return { cleaningType: type, items: items.length > 0 ? items : DEFAULT_CHECKLISTS[type], isDefault: !row, version: row?.version ?? null };
    });
  },

  // Sets a type's checklist. New requests copy it; requests already raised keep theirs.
  async setChecklist(ctx: AuthedContext, type: CleaningType, input: ChecklistInput) {
    await prisma.$transaction(async (tx) => {
      const before = await repo.findTemplate(ctx.user.branchId, type, tx);
      if (before) {
        if (input.version === undefined) throw businessRule('VERSION_REQUIRED', 'Reload the page and try again.');
        assertVersion('checklist', before, input.version);
        await repo.updateTemplate(before.id, { items: input.items, updatedBy: ctx.user.id }, input.version, tx);
      } else {
        await repo.createTemplate({ ...scope(ctx), ...stamp(ctx), cleaningType: type, items: input.items }, tx);
      }
      await auditService.record(ctx, { action: before ? 'update' : 'create', entity: 'housekeeping_checklist', entityId: before?.id ?? type, summary: `Set the ${TYPE_WORDS[type]} checklist (${input.items.length} items)` }, tx);
    });
    return (await housekeepingService.listChecklists(ctx)).find((c) => c.cleaningType === type)!;
  },
};
