import { businessRule, conflict, notFound } from '../../common/errors.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import { ageInMonths, findActiveRange, formatReferenceRange, judgeLabValue, type RangeDef } from './lab-flags.ts';
import { labRepository as repo } from './lab.repository.ts';

export const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
export const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });

// ---- Helpers ----------------------------------------------------------------

export type ParameterRow = Awaited<ReturnType<typeof repo.findParameters>>[number];
export type FlagPatient = { gender: string; dateOfBirth: Date };

export const isCritical = (flag: string | null | undefined): flag is 'LL' | 'HH' => flag === 'LL' || flag === 'HH';

// Lab staff see results before verification; everyone else only after.
export const canSeeUnverified = (ctx: AuthedContext) =>
  ctx.user.permissions.has('lab.results.enter') || ctx.user.permissions.has('lab.results.verify');

// The results in force: a re-entered or corrected result replaces the one it points at.
export function currentResults<R extends { id: string; previousResultId: string | null }>(results: R[]): R[] {
  const replaced = new Set(results.map((r) => r.previousResultId).filter((v): v is string => Boolean(v)));
  return results.filter((r) => !replaced.has(r.id));
}

// Read the order inside the saving transaction and check the version the client loaded.
export async function orderForUpdate(ctx: AuthedContext, id: string, expectedVersion: number, tx: Db) {
  const order = await repo.findOrderById(ctx.user.branchId, id, tx);
  if (!order) throw notFound('Lab order');
  assertVersion('lab order', order, expectedVersion);
  return order;
}

export function patientForFlags(patient: { gender: string | null; dateOfBirth: string | Date | null }): FlagPatient {
  return { gender: patient.gender ?? 'ANY', dateOfBirth: new Date(patient.dateOfBirth ?? Date.now()) };
}

// Flag, unit and reference range for one value, judged on the patient's sex and age when the
// sample was taken. All three are copied onto the result row, so later edits to the test master
// never change a result already entered.
export function judge(param: ParameterRow | undefined, value: string, patient: FlagPatient, at: Date) {
  const n = Number(value.trim());
  const isNum = value.trim() !== '' && Number.isFinite(n);
  if (!param) return { numericValue: isNum ? n : null, unit: null, referenceRange: null, flag: null };

  const config = {
    defaultNormalLow: param.defaultNormalLow,
    defaultNormalHigh: param.defaultNormalHigh,
    defaultCriticalLow: param.defaultCriticalLow,
    defaultCriticalHigh: param.defaultCriticalHigh,
    ranges: param.ranges.map(
      (rng): RangeDef => ({
        gender: rng.gender,
        minAgeMonths: rng.minAgeMonths,
        maxAgeMonths: rng.maxAgeMonths,
        normalLow: rng.normalLow,
        normalHigh: rng.normalHigh,
        criticalLow: rng.criticalLow,
        criticalHigh: rng.criticalHigh,
      }),
    ),
  };
  const range = findActiveRange(config, patient.gender, ageInMonths(patient.dateOfBirth, at));
  const text = formatReferenceRange(range, param.unit);
  return {
    numericValue: isNum ? n : null,
    unit: param.unit,
    referenceRange: text === '—' ? null : text,
    flag: isNum ? judgeLabValue(n, config, patient, at) : null,
  };
}

// ---- Packages and outsourcing helpers ----------------------------------------

export const CLOCK_SKEW_MS = 5 * 60 * 1000;

export type OutsourceRow = {
  outsourcedAt: Date | null;
  outsourceReceivedAt: Date | null;
  outsourceExpectedAt: Date | null;
};

export const isPendingOutside = (i: OutsourceRow) => Boolean(i.outsourcedAt) && !i.outsourceReceivedAt;
export const isOverdue = (i: OutsourceRow, now: Date) => isPendingOutside(i) && Boolean(i.outsourceExpectedAt) && i.outsourceExpectedAt! < now;

// Worklist columns: how many tests are with an outside lab now, and whether any is past its date.
export function outsourceSummary(items: OutsourceRow[], now: Date = new Date()) {
  return {
    outsourcedCount: items.filter(isPendingOutside).length,
    outsourceOverdue: items.some((i) => isOverdue(i, now)),
  };
}

export function outsourceDetail(
  item: OutsourceRow & { outsourceLabName: string | null; outsourceReference: string | null; outsourcedBy: string | null; outsourceReceivedBy: string | null },
  userNames: Map<string, string>,
  now: Date = new Date(),
) {
  if (!item.outsourcedAt) return null;
  const who = (id: string | null) => (id ? { id, name: userNames.get(id) ?? 'Staff' } : null);
  return {
    labName: item.outsourceLabName ?? '',
    sentAt: item.outsourcedAt.toISOString(),
    sentBy: who(item.outsourcedBy),
    expectedAt: item.outsourceExpectedAt?.toISOString() ?? null,
    reference: item.outsourceReference,
    receivedAt: item.outsourceReceivedAt?.toISOString() ?? null,
    receivedBy: who(item.outsourceReceivedBy),
    overdue: isOverdue(item, now),
  };
}

export function pickItems<I extends { id: string; status: string }>(items: I[], ids: string[]) {
  const byId = new Map(items.map((i) => [i.id, i]));
  return [...new Set(ids)].map((itemId) => {
    const item = byId.get(itemId);
    if (!item || item.status === 'CANCELLED') throw businessRule('INVALID_ITEM', 'A selected test is not on this order.');
    return item;
  });
}
