import { auditService, diffChanges } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { assertVersion, staleRecord } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { dayRangeIn, todayIn } from '../../common/time-zone.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { DietType } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { ipdService } from '../ipd/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { dietRepository as repo, type OrderWithType } from './diet.repository.ts';
import {
  DIET_MEALS,
  type CreateDietOrderInput,
  type CreateDietTypeInput,
  type DietMeal,
  type ListDietTypesQuery,
  type MarkServedInput,
  type StopDietOrderInput,
  type UpdateDietTypeInput,
} from './diet.schemas.ts';

const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });
const dayDate = (day: string) => new Date(`${day}T00:00:00Z`);

type AdmissionBrief = Awaited<ReturnType<typeof ipdService.admissionBrief>>;

async function timezone(ctx: AuthedContext) {
  return (await settingsService.getHospitalSummary(ctx.user.hospitalId)).timezone;
}

function toType(t: DietType) {
  return {
    id: t.id,
    name: t.name,
    description: t.description,
    dailyChargeMinor: t.dailyChargeMinor,
    serviceId: t.serviceId,
    isActive: t.isActive,
    version: t.version,
  };
}

// An order is in force only while it is ACTIVE and the patient is still admitted: discharge ends
// the diet without touching the order row (IPD publishes no discharge event).
function toOrder(o: OrderWithType, admitted: boolean, names: Map<string, string>) {
  return {
    id: o.id,
    admissionId: o.admissionId,
    patientId: o.patientId,
    dietType: { id: o.dietType.id, name: o.dietType.name },
    texture: o.texture,
    restrictions: o.restrictions,
    meals: DIET_MEALS.filter((m) => o.meals.includes(m)),
    startAt: o.startAt.toISOString(),
    endAt: o.endAt?.toISOString() ?? null,
    notes: o.notes,
    status: o.status,
    inForce: o.status === 'ACTIVE' && admitted,
    orderedBy: { id: o.orderedBy, name: names.get(o.orderedBy) ?? null },
    endedAt: o.endedAt?.toISOString() ?? null,
    endReason: o.endReason,
    createdAt: o.createdAt.toISOString(),
    version: o.version,
  };
}

async function typeOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findType(ctx.user.branchId, id, db);
  if (!row) throw notFound('Diet type');
  return row;
}

function assertAdmitted(admission: AdmissionBrief) {
  if (admission.status !== 'ADMITTED') throw businessRule('ADMISSION_NOT_ACTIVE', 'This patient has been discharged. Diet orders are only for admitted patients.');
}

export const dietService = {
  // ---- Diet types ------------------------------------------------------------------------------

  async listTypes(ctx: AuthedContext, query: ListDietTypesQuery) {
    const { rows, total } = await repo.listTypes(ctx.user.branchId, query);
    return toPage(rows.map(toType), total, query);
  },

  async createType(ctx: AuthedContext, input: CreateDietTypeInput) {
    return prisma.$transaction(async (tx) => {
      if (await repo.findTypeByName(ctx.user.branchId, input.name, tx)) throw businessRule('DUPLICATE_DIET_TYPE', `A diet called ${input.name} already exists.`);
      const row = await repo.createType({ ...scope(ctx), ...stamp(ctx), ...input }, tx);
      await auditService.record(ctx, { action: 'create', entity: 'diet_type', entityId: row.id, summary: `Added diet type ${row.name}` }, tx);
      return toType(row);
    });
  },

  async updateType(ctx: AuthedContext, id: string, input: UpdateDietTypeInput) {
    return prisma.$transaction(async (tx) => {
      const before = await typeOrThrow(ctx, id, tx);
      assertVersion('diet type', before, input.version);
      const same = await repo.findTypeByName(ctx.user.branchId, input.name, tx);
      if (same && same.id !== id) throw businessRule('DUPLICATE_DIET_TYPE', `A diet called ${input.name} already exists.`);
      const { version, ...fields } = input;
      const after = await repo.updateType(id, { ...fields, updatedBy: ctx.user.id }, version, tx);
      const changes = diffChanges(before, after, ['name', 'description', 'dailyChargeMinor', 'serviceId', 'isActive'] as const);
      await auditService.record(ctx, { action: 'update', entity: 'diet_type', entityId: id, summary: `Updated diet type ${after.name}`, changes }, tx);
      return toType(after);
    });
  },

  // ---- Orders ----------------------------------------------------------------------------------

  // The admission's diet orders (newest first) with the patient's recorded allergies.
  async admissionDiet(ctx: AuthedContext, admissionId: string) {
    const admission = await ipdService.admissionBrief(ctx, admissionId);
    const [orders, allergies] = await Promise.all([repo.ordersForAdmission(ctx.user.branchId, admissionId), patientsService.allergies(ctx, admission.patientId)]);
    const names = await usersService.names(ctx, orders.map((o) => o.orderedBy));
    await auditService.record(ctx, {
      action: 'read',
      entity: 'diet_order',
      entityId: admissionId,
      patientId: admission.patientId,
      summary: `Viewed diet orders of admission ${admission.admissionNumber}`,
    });
    const admitted = admission.status === 'ADMITTED';
    return {
      admission: { id: admission.id, admissionNumber: admission.admissionNumber, patientId: admission.patientId, status: admission.status, wardName: admission.wardName, bedCode: admission.bedCode },
      allergies,
      orders: orders.map((o) => toOrder(o, admitted, names)),
    };
  },

  // One active order per admission: a new order supersedes the old one in the same transaction,
  // under a per-admission lock.
  async createOrder(ctx: AuthedContext, admissionId: string, input: CreateDietOrderInput) {
    return prisma.$transaction(async (tx) => {
      await repo.lockAdmission(admissionId, tx);
      const admission = await ipdService.admissionBrief(ctx, admissionId, tx);
      assertAdmitted(admission);
      const type = await typeOrThrow(ctx, input.dietTypeId, tx);
      if (!type.isActive) throw businessRule('DIET_TYPE_INACTIVE', `${type.name} is no longer in use. Choose another diet.`);
      const now = new Date();
      const startAt = input.startAt ?? now;
      if (input.endAt && input.endAt <= startAt) throw businessRule('INVALID_DATE', 'The end must be after the start.');

      const current = await repo.findActiveOrder(ctx.user.branchId, admissionId, tx);
      if (current) {
        await repo.endOrder(current.id, { status: 'SUPERSEDED', endedAt: now, endedBy: ctx.user.id, endReason: `Replaced by a new ${type.name} order`, updatedBy: ctx.user.id }, undefined, tx);
      }
      const row = await repo.createOrder(
        {
          ...scope(ctx),
          ...stamp(ctx),
          admissionId,
          patientId: admission.patientId,
          dietTypeId: type.id,
          texture: input.texture,
          restrictions: input.restrictions,
          meals: input.meals,
          startAt,
          endAt: input.endAt,
          notes: input.notes,
          orderedBy: ctx.user.id,
        },
        tx,
      );
      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'diet_order',
          entityId: row.id,
          patientId: admission.patientId,
          summary: `Ordered ${type.name} diet for admission ${admission.admissionNumber}${current ? ` (replaces ${current.dietType.name})` : ''}`,
        },
        tx,
      );
      return toOrder(row, true, new Map([[ctx.user.id, ctx.user.name]]));
    });
  },

  async stopOrder(ctx: AuthedContext, orderId: string, input: StopDietOrderInput) {
    return prisma.$transaction(async (tx) => {
      const before = await repo.findOrder(ctx.user.branchId, orderId, tx);
      if (!before) throw notFound('Diet order');
      if (before.status !== 'ACTIVE') throw businessRule('ORDER_NOT_ACTIVE', 'This diet order has already ended.');
      assertVersion('diet order', before, input.version);
      const after = await repo
        .endOrder(orderId, { status: 'STOPPED', endedAt: new Date(), endedBy: ctx.user.id, endReason: input.reason, updatedBy: ctx.user.id }, input.version, tx)
        .catch(() => {
          throw staleRecord('diet order');
        });
      await auditService.record(
        ctx,
        { action: 'update', entity: 'diet_order', entityId: orderId, patientId: before.patientId, summary: `Stopped ${before.dietType.name} diet: ${input.reason}` },
        tx,
      );
      const admission = await ipdService.admissionBrief(ctx, before.admissionId, tx);
      return toOrder(after, admission.status === 'ADMITTED', await usersService.names(ctx, [after.orderedBy]));
    });
  },

  // ---- Kitchen ---------------------------------------------------------------------------------

  // The day's meal list: every admitted patient with an order in force that day, by ward, with the
  // meals ordered and whether each was served, and counts per ward, meal and diet type.
  async kitchen(ctx: AuthedContext, date?: string) {
    const tz = await timezone(ctx);
    const day = date ?? todayIn(tz);
    const { start, end } = dayRangeIn(tz, day);
    const [orders, servings] = await Promise.all([repo.activeOrdersBetween(ctx.user.branchId, start, end), repo.servingsOn(ctx.user.branchId, dayDate(day))]);

    const admissionIds = [...new Set(orders.map((o) => o.admissionId))];
    const briefs = new Map<string, AdmissionBrief>();
    await Promise.all(admissionIds.map(async (id) => briefs.set(id, await ipdService.admissionBrief(ctx, id))));
    const inForce = orders.filter((o) => briefs.get(o.admissionId)?.status === 'ADMITTED');

    const patientIds = [...new Set(inForce.map((o) => o.patientId))];
    const [patients, allergyLists, names] = await Promise.all([
      patientsService.briefs(ctx, patientIds),
      Promise.all(patientIds.map(async (id) => [id, await patientsService.allergies(ctx, id)] as const)),
      usersService.names(ctx, servings.map((s) => s.servedBy)),
    ]);
    const allergies = new Map(allergyLists);
    const served = new Map(servings.map((s) => [`${s.admissionId}:${s.meal}`, s]));

    const entries = inForce
      .map((o) => {
        const a = briefs.get(o.admissionId)!;
        const p = patients.get(o.patientId);
        return {
          orderId: o.id,
          admissionId: o.admissionId,
          admissionNumber: a.admissionNumber,
          patientId: o.patientId,
          patientName: p?.fullName ?? 'Unknown patient',
          mrn: p?.mrn ?? '',
          wardName: a.wardName,
          bedCode: a.bedCode,
          dietType: { id: o.dietType.id, name: o.dietType.name },
          texture: o.texture,
          restrictions: o.restrictions,
          notes: o.notes,
          allergies: allergies.get(o.patientId) ?? [],
          meals: DIET_MEALS.filter((m) => o.meals.includes(m)).map((meal) => {
            const s = served.get(`${o.admissionId}:${meal}`);
            return { meal, servedAt: s?.servedAt.toISOString() ?? null, servedByName: s ? (names.get(s.servedBy) ?? null) : null };
          }),
        };
      })
      .sort((x, y) => x.wardName.localeCompare(y.wardName) || x.bedCode.localeCompare(y.bedCode, undefined, { numeric: true }));

    const counts = new Map<string, { meal: DietMeal; wardName: string; dietTypeId: string; dietTypeName: string; count: number }>();
    for (const e of entries) {
      for (const m of e.meals) {
        const key = `${m.meal}:${e.wardName}:${e.dietType.id}`;
        const c = counts.get(key) ?? { meal: m.meal, wardName: e.wardName, dietTypeId: e.dietType.id, dietTypeName: e.dietType.name, count: 0 };
        c.count += 1;
        counts.set(key, c);
      }
    }

    // The list shows each patient's allergies: the read is audited per patient.
    for (const patientId of patientIds) {
      await auditService.record(ctx, { action: 'read', entity: 'diet_order', entityId: patientId, patientId, summary: `Viewed the kitchen meal list for ${day}` });
    }
    return { date: day, entries, counts: [...counts.values()] };
  },

  async markServed(ctx: AuthedContext, input: MarkServedInput) {
    const tz = await timezone(ctx);
    const today = todayIn(tz);
    if (input.date > today) throw businessRule('INVALID_DATE', 'A meal cannot be marked served for a future day.');
    return prisma.$transaction(async (tx) => {
      const order = await repo.findOrder(ctx.user.branchId, input.orderId, tx);
      if (!order) throw notFound('Diet order');
      if (order.status !== 'ACTIVE') throw businessRule('ORDER_NOT_ACTIVE', 'This diet order has ended. Reload the meal list.');
      const admission = await ipdService.admissionBrief(ctx, order.admissionId, tx);
      assertAdmitted(admission);
      if (!order.meals.includes(input.meal)) throw businessRule('MEAL_NOT_ORDERED', 'This meal is not on the patient’s diet order.');
      const { start, end } = dayRangeIn(tz, input.date);
      if (order.startAt >= end || (order.endAt && order.endAt <= start)) throw businessRule('ORDER_NOT_IN_FORCE', 'The diet order does not cover this day.');
      const mealDate = dayDate(input.date);
      if (await repo.findServing(order.admissionId, mealDate, input.meal, tx)) throw businessRule('ALREADY_SERVED', 'This meal has already been marked served.');
      const row = await repo.createServing(
        { ...scope(ctx), ...stamp(ctx), orderId: order.id, admissionId: order.admissionId, patientId: order.patientId, mealDate, meal: input.meal, servedAt: new Date(), servedBy: ctx.user.id },
        tx,
      );
      await auditService.record(
        ctx,
        { action: 'create', entity: 'diet_serving', entityId: row.id, patientId: order.patientId, summary: `Served ${input.meal.toLowerCase()} (${order.dietType.name}) on ${input.date} for admission ${admission.admissionNumber}` },
        tx,
      );
      return { orderId: order.id, admissionId: order.admissionId, meal: row.meal, date: input.date, servedAt: row.servedAt.toISOString(), servedByName: ctx.user.name };
    });
  },
};
