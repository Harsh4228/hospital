import { auditService, diffChanges } from '../../audit/index.ts';
import { businessRule, conflict, notFound } from '../../common/errors.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { CssdIssue, CssdSet } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { settingsService } from '../settings/index.ts';
import { cssdRepository as repo, type CycleRow } from './cssd.repository.ts';
import type {
  CreateCycleInput,
  IndicatorResult,
  IssueInput,
  ListCyclesQuery,
  ListSetsQuery,
  ResultsInput,
  ReturnInput,
  SetContentItem,
  SetInput,
  SetStatus,
  UpdateSetInput,
} from './cssd.schemas.ts';
import { publishLoadRecalled } from './events/load-recalled.ts';
import { cycleOutcome, isExpired, issueBlock, loadBlock, sterileUntil } from './lifecycle.ts';

const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const SET_FIELDS = ['code', 'name', 'contents', 'departmentId', 'sterileDays', 'isActive'] as const;
const METHOD_WORDS = { STEAM: 'steam', ETO: 'ETO', PLASMA: 'plasma' } as const;
const ref = (id: string | null, names: Map<string, string>, fallback: string) => (id ? { id, name: names.get(id) ?? fallback } : null);

// ---- Presenting --------------------------------------------------------------------------------

function toSet(s: CssdSet, refs: { departments: Map<string, string>; cycles: Map<string, string> }, now = new Date()) {
  return {
    id: s.id,
    code: s.code,
    name: s.name,
    contents: (s.contents ?? []) as SetContentItem[],
    department: ref(s.departmentId, refs.departments, 'Department'),
    sterileDays: s.sterileDays,
    isActive: s.isActive,
    status: s.status,
    expired: isExpired(s, now),
    sterileUntil: s.sterileUntil?.toISOString() ?? null,
    lastCycle: s.lastCycleId ? { id: s.lastCycleId, cycleNumber: refs.cycles.get(s.lastCycleId) ?? '' } : null,
    issuedTo: ref(s.issuedToDepartmentId, refs.departments, 'Department'),
    issuedAt: s.issuedAt?.toISOString() ?? null,
    recalledAt: s.recalledAt?.toISOString() ?? null,
    version: s.version,
    updatedAt: s.updatedAt.toISOString(),
  };
}

async function presentSets(ctx: AuthedContext, rows: CssdSet[]) {
  const [departments, cycles] = await Promise.all([
    settingsService.departmentNames(ctx, rows.flatMap((r) => [r.departmentId, r.issuedToDepartmentId]).filter((id): id is string => !!id)),
    repo.cycleNumbers([...new Set(rows.flatMap((r) => (r.lastCycleId ? [r.lastCycleId] : [])))]),
  ]);
  return rows.map((r) => toSet(r, { departments, cycles }));
}

const oneSet = async (ctx: AuthedContext, row: CssdSet) => (await presentSets(ctx, [row]))[0]!;

async function presentCycle(ctx: AuthedContext, c: CycleRow) {
  const departments = await settingsService.departmentNames(ctx, c.sets.flatMap((cs) => (cs.set.issuedToDepartmentId ? [cs.set.issuedToDepartmentId] : [])));
  const sets = c.sets.map(({ set }) => {
    // Loaded again since: what happens to it now belongs to that later cycle.
    const movedOn = set.lastCycleId !== c.id;
    return {
      id: set.id,
      code: set.code,
      name: set.name,
      status: set.status,
      expired: isExpired(set, new Date()),
      movedOn,
      issuedTo: movedOn ? null : ref(set.issuedToDepartmentId, departments, 'Department'),
    };
  });
  return {
    id: c.id,
    cycleNumber: c.cycleNumber,
    sterilizerName: c.sterilizerName,
    loadNumber: c.loadNumber,
    method: c.method,
    status: c.status,
    startedAt: c.startedAt.toISOString(),
    endedAt: c.endedAt?.toISOString() ?? null,
    chemicalResult: c.chemicalResult,
    biologicalResult: c.biologicalResult,
    note: c.note,
    failedAt: c.failedAt?.toISOString() ?? null,
    sets,
    // Recalled sets of a failed load still out at a department: they may be used on a patient.
    recalledAtDepartments: c.status === 'FAILED' ? sets.filter((s) => !s.movedOn && s.status === 'NEEDS_REPROCESSING' && s.issuedTo).length : 0,
    version: c.version,
  };
}

async function setOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const s = await repo.findSet(ctx.user.branchId, id, db);
  if (!s) throw notFound('Instrument set');
  return s;
}

async function cycleOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const c = await repo.findCycle(ctx.user.branchId, id, db);
  if (!c) throw notFound('Sterilisation cycle');
  return c;
}

// A recorded PASS or FAIL is a fact about that load: it is never changed afterwards.
function checkResult(label: string, before: IndicatorResult, next: IndicatorResult | undefined) {
  if (next === undefined || next === before) return;
  if (before !== 'PENDING') throw businessRule('INDICATOR_FINAL', `The ${label} indicator is already recorded as ${before}. It cannot be changed.`);
}

export const cssdService = {
  // ---- Sets ------------------------------------------------------------------------------------

  async listSets(ctx: AuthedContext, query: ListSetsQuery) {
    const { rows, total } = await repo.listSets(ctx.user.branchId, query, new Date());
    return toPage(await presentSets(ctx, rows), total, query);
  },

  async getSet(ctx: AuthedContext, id: string) {
    const s = await setOrThrow(ctx, id);
    const issues = await repo.issuesOfSet(id);
    const [view, departments, users, cycles] = await Promise.all([
      oneSet(ctx, s),
      settingsService.departmentNames(ctx, issues.map((i) => i.departmentId)),
      usersService.names(ctx, issues.flatMap((i) => [i.issuedBy, i.returnedBy]).filter((u): u is string => !!u)),
      repo.cycleNumbers([...new Set(issues.flatMap((i) => (i.cycleId ? [i.cycleId] : [])))]),
    ]);
    return {
      ...view,
      issues: issues.map((i: CssdIssue) => ({
        id: i.id,
        department: { id: i.departmentId, name: departments.get(i.departmentId) ?? 'Department' },
        cycleNumber: i.cycleId ? (cycles.get(i.cycleId) ?? null) : null,
        issuedAt: i.issuedAt.toISOString(),
        issuedByName: users.get(i.issuedBy) ?? null,
        returnedAt: i.returnedAt?.toISOString() ?? null,
        returnedByName: i.returnedBy ? (users.get(i.returnedBy) ?? null) : null,
        note: i.note,
      })),
    };
  },

  async createSet(ctx: AuthedContext, input: SetInput) {
    if (input.departmentId && !(await settingsService.getDepartment(ctx, input.departmentId))) throw businessRule('DEPARTMENT_NOT_FOUND', 'Choose a department of this branch.');
    const row = await prisma.$transaction(async (tx) => {
      if (await repo.findSetByCode(ctx.user.branchId, input.code, tx)) throw conflict(`A set with code ${input.code} already exists.`);
      // A new set has not been sterilised yet.
      const created = await repo.createSet({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId, ...stamp(ctx), ...input, status: 'DIRTY' }, tx);
      await auditService.record(ctx, { action: 'create', entity: 'cssd_set', entityId: created.id, summary: `Added instrument set ${input.code} ${input.name}` }, tx);
      return created;
    });
    return oneSet(ctx, row);
  },

  async updateSet(ctx: AuthedContext, id: string, input: UpdateSetInput) {
    const { version, ...changes } = input;
    if (changes.departmentId && !(await settingsService.getDepartment(ctx, changes.departmentId))) throw businessRule('DEPARTMENT_NOT_FOUND', 'Choose a department of this branch.');
    const row = await prisma.$transaction(async (tx) => {
      const before = await setOrThrow(ctx, id, tx);
      assertVersion('instrument set', before, version);
      if (changes.code && changes.code !== before.code && (await repo.findSetByCode(ctx.user.branchId, changes.code, tx))) {
        throw conflict(`A set with code ${changes.code} already exists.`);
      }
      if (changes.isActive === false && (before.status === 'ISSUED' || before.status === 'IN_CYCLE')) {
        throw businessRule('SET_IN_USE', 'Take the set back, or let its cycle finish, before marking it not in use.');
      }
      const after = await repo.updateSet(id, { ...changes, updatedBy: ctx.user.id }, version, tx);
      const diff = diffChanges(before as Record<string, unknown>, after as Record<string, unknown>, SET_FIELDS);
      if (diff) await auditService.record(ctx, { action: 'update', entity: 'cssd_set', entityId: id, summary: `Updated instrument set ${after.code}`, changes: diff }, tx);
      return after;
    });
    return oneSet(ctx, row);
  },

  // A sterile, in-date set out to a department (OT, ward).
  async issueSet(ctx: AuthedContext, id: string, input: IssueInput) {
    const department = await settingsService.getDepartment(ctx, input.departmentId);
    if (!department || !department.isActive) throw businessRule('DEPARTMENT_NOT_FOUND', 'Choose an active department of this branch.');
    const now = new Date();
    const row = await prisma.$transaction(async (tx) => {
      const before = await setOrThrow(ctx, id, tx);
      assertVersion('instrument set', before, input.version);
      const block = issueBlock(before, now);
      if (block) throw businessRule(block.code, block.message);
      const after = await repo.updateSet(id, { status: 'ISSUED', issuedToDepartmentId: department.id, issuedAt: now, updatedBy: ctx.user.id }, input.version, tx);
      await repo.createIssue(
        { hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId, ...stamp(ctx), setId: id, departmentId: department.id, cycleId: before.lastCycleId, issuedAt: now, issuedBy: ctx.user.id, note: input.note },
        tx,
      );
      await auditService.record(
        ctx,
        { action: 'update', entity: 'cssd_set', entityId: id, summary: `Issued set ${before.code} to ${department.name}`, changes: { status: { from: before.status, to: 'ISSUED' } } },
        tx,
      );
      return after;
    });
    return oneSet(ctx, row);
  },

  // Back from a department: used, so it goes into the next cycle. A recalled set brought back
  // stays "Needs reprocessing".
  async returnSet(ctx: AuthedContext, id: string, input: ReturnInput) {
    const now = new Date();
    const row = await prisma.$transaction(async (tx) => {
      const before = await setOrThrow(ctx, id, tx);
      assertVersion('instrument set', before, input.version);
      const recalled = before.status === 'NEEDS_REPROCESSING' && !!before.issuedToDepartmentId;
      if (before.status !== 'ISSUED' && !recalled) throw businessRule('INVALID_STATUS_CHANGE', 'Only a set out at a department can be taken back.');
      const status: SetStatus = recalled ? 'NEEDS_REPROCESSING' : 'DIRTY';
      const after = await repo.updateSet(id, { status, issuedToDepartmentId: null, issuedAt: null, sterileUntil: null, updatedBy: ctx.user.id }, input.version, tx);
      const open = await repo.openIssue(id, tx);
      if (open) await repo.closeIssue(open.id, { returnedAt: now, returnedBy: ctx.user.id, updatedBy: ctx.user.id, note: input.note ?? open.note }, tx);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'cssd_set', entityId: id, summary: `Took back set ${before.code}${recalled ? ' (recalled)' : ''}`, changes: { status: { from: before.status, to: status } } },
        tx,
      );
      return after;
    });
    return oneSet(ctx, row);
  },

  // ---- Cycles ----------------------------------------------------------------------------------

  async listCycles(ctx: AuthedContext, query: ListCyclesQuery) {
    const { rows, total } = await repo.listCycles(ctx.user.branchId, query);
    return toPage(await Promise.all(rows.map((r) => presentCycle(ctx, r))), total, query);
  },

  async getCycle(ctx: AuthedContext, id: string) {
    return presentCycle(ctx, await cycleOrThrow(ctx, id));
  },

  // Loads dirty, recalled or expired sets into a steriliser.
  async createCycle(ctx: AuthedContext, input: CreateCycleInput) {
    const now = new Date();
    const startedAt = input.startedAt ?? now;
    if (startedAt.getTime() > now.getTime() + 5 * 60_000) throw businessRule('FUTURE_TIME', 'A cycle cannot start in the future.');
    const row = await prisma.$transaction(async (tx) => {
      const sets = await repo.findSets(ctx.user.branchId, input.setIds, tx);
      if (sets.length !== input.setIds.length) throw notFound('Instrument set');
      for (const s of sets) {
        const why = s.issuedToDepartmentId ? 'is still at a department; take it back first' : loadBlock(s, now);
        if (why) throw businessRule('INVALID_STATUS_CHANGE', `Set ${s.code} ${why}.`, { setId: s.id });
      }
      const cycleNumber = await settingsService.nextId(ctx, 'cssd_cycle', tx);
      const created = await repo.createCycle(
        {
          hospitalId: ctx.user.hospitalId,
          branchId: ctx.user.branchId,
          ...stamp(ctx),
          cycleNumber,
          sterilizerName: input.sterilizerName,
          loadNumber: input.loadNumber,
          method: input.method,
          startedAt,
          note: input.note,
          sets: { create: input.setIds.map((setId) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId, ...stamp(ctx), setId })) },
        },
        tx,
      );
      // Guarded move: a set issued or loaded by someone else meanwhile rolls the whole load back.
      const moved = await repo.moveSets(
        input.setIds,
        { status: { in: ['DIRTY', 'NEEDS_REPROCESSING', 'AVAILABLE'] }, issuedToDepartmentId: null },
        { status: 'IN_CYCLE', lastCycleId: created.id, sterileUntil: null, recalledAt: null, recallCycleId: null, updatedBy: ctx.user.id },
        tx,
      );
      if (moved !== input.setIds.length) throw conflict('A set in this load was changed by someone else. Reload and try again.');
      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'cssd_cycle',
          entityId: created.id,
          summary: `Started ${cycleNumber}: ${METHOD_WORDS[input.method]} load ${input.loadNumber} in ${input.sterilizerName} with ${sets.map((s) => s.code).join(', ')}`,
        },
        tx,
      );
      return repo.findCycle(ctx.user.branchId, created.id, tx).then((c) => c!);
    });
    return presentCycle(ctx, row);
  },

  // Records the end time and the chemical / biological indicator results.
  //   chemical PASS (cycle ended): sets of the load become sterile, with their expiry date;
  //   both PASS: the cycle is completed;
  //   any FAIL: the cycle failed and every set of the load is recalled to "Needs reprocessing",
  //   wherever it is, including sets already issued to a department.
  async recordResults(ctx: AuthedContext, id: string, input: ResultsInput) {
    const now = new Date();
    const result = await prisma.$transaction(async (tx) => {
      const before = await cycleOrThrow(ctx, id, tx);
      assertVersion('cycle', before, input.version);
      if (before.status !== 'IN_PROGRESS') throw businessRule('CYCLE_CLOSED', `This cycle is ${before.status === 'FAILED' ? 'failed' : 'completed'}. Its results cannot change.`);
      checkResult('chemical', before.chemicalResult, input.chemicalResult);
      checkResult('biological', before.biologicalResult, input.biologicalResult);
      const chemical = input.chemicalResult ?? before.chemicalResult;
      const biological = input.biologicalResult ?? before.biologicalResult;
      let endedAt = input.endedAt === undefined ? before.endedAt : input.endedAt;
      if (endedAt && endedAt.getTime() < before.startedAt.getTime()) throw businessRule('END_BEFORE_START', 'The cycle cannot end before it started.');
      if (endedAt && endedAt.getTime() > now.getTime() + 5 * 60_000) throw businessRule('FUTURE_TIME', 'The end time cannot be in the future.');
      const outcome = cycleOutcome(chemical, biological);
      if (outcome !== 'WAIT' && !endedAt) endedAt = now;

      const data: Record<string, unknown> = { chemicalResult: chemical, biologicalResult: biological, endedAt, updatedBy: ctx.user.id };
      if (input.note) data['note'] = input.note;
      let recalled: CssdSet[] = [];
      if (outcome === 'FAILED') {
        data['status'] = 'FAILED';
        data['failedAt'] = now;
        recalled = await repo.setsOfCycle(id, ['IN_CYCLE', 'AVAILABLE', 'ISSUED'], tx);
        if (recalled.length > 0) {
          // Issued sets keep issuedToDepartmentId: the board shows where to fetch them from.
          await repo.moveSets(
            recalled.map((s) => s.id),
            { lastCycleId: id, status: { in: ['IN_CYCLE', 'AVAILABLE', 'ISSUED'] } },
            { status: 'NEEDS_REPROCESSING', sterileUntil: null, recalledAt: now, recallCycleId: id, updatedBy: ctx.user.id },
            tx,
          );
        }
      } else {
        if (outcome === 'COMPLETED') data['status'] = 'COMPLETED';
        if (outcome === 'RELEASE' || outcome === 'COMPLETED') {
          // Each set keeps its own shelf life.
          for (const s of await repo.setsOfCycle(id, ['IN_CYCLE'], tx)) {
            await repo.moveSets([s.id], { status: 'IN_CYCLE', lastCycleId: id }, { status: 'AVAILABLE', sterileUntil: sterileUntil(endedAt!, s.sterileDays), updatedBy: ctx.user.id }, tx);
          }
        }
      }
      const after = await repo.updateCycle(id, data, input.version, tx);
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'cssd_cycle',
          entityId: id,
          summary: `Recorded results of ${before.cycleNumber}: chemical ${chemical}, biological ${biological}${outcome === 'FAILED' ? `; load failed, ${recalled.length} sets recalled` : ''}`,
          changes: diffChanges(before as Record<string, unknown>, after as Record<string, unknown>, ['chemicalResult', 'biologicalResult', 'endedAt', 'status']),
        },
        tx,
      );
      if (recalled.length > 0) {
        await auditService.recordMany(
          ctx,
          recalled.map((s) => ({
            action: 'update' as const,
            entity: 'cssd_set',
            entityId: s.id,
            summary: `Recalled set ${s.code}: ${before.cycleNumber} failed an indicator${s.issuedToDepartmentId ? ' while the set was issued' : ''}`,
            changes: { status: { from: s.status, to: 'NEEDS_REPROCESSING' } },
          })),
          tx,
        );
        const issued = recalled.filter((s) => s.status === 'ISSUED' && s.issuedToDepartmentId);
        await publishLoadRecalled(
          ctx,
          {
            cycleId: id,
            cycleNumber: before.cycleNumber,
            setIds: recalled.map((s) => s.id),
            issuedSets: issued.map((s) => ({ setId: s.id, code: s.code, departmentId: s.issuedToDepartmentId! })),
          },
          tx,
        );
      }
      return after;
    });
    return presentCycle(ctx, result);
  },
};
