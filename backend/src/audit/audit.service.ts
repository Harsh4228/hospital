import { prisma, type Db, type Prisma } from '../database/client.ts';
import { toPage } from '../common/pagination.ts';
import type { AuthedContext, RequestContext } from '../common/request-context.ts';
import { auditRepository } from './audit.repository.ts';
import type { AuditAction, AuditLogQuery } from './audit.schemas.ts';

export interface AuditEntry {
  action: AuditAction;
  entity: string;
  entityId?: string | null;
  patientId?: string | null;
  summary?: string;
  changes?: Record<string, { from: unknown; to: unknown }> | null;
  // For events before login (failed login), when ctx has no user yet.
  actor?: { id: string | null; name: string | null; hospitalId: string | null; branchId: string | null };
}

type Comparable = Record<string, unknown>;

function normalize(value: unknown) {
  return value instanceof Date ? value.toISOString() : value;
}

// Field-by-field changes between two versions of a record, limited to the given fields.
export function diffChanges<T extends Comparable>(before: T, after: T, fields: readonly (keyof T & string)[]) {
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const field of fields) {
    const from = normalize(before[field]);
    const to = normalize(after[field]);
    if (JSON.stringify(from) !== JSON.stringify(to)) changes[field] = { from: from ?? null, to: to ?? null };
  }
  return Object.keys(changes).length > 0 ? changes : null;
}

function toRow(ctx: RequestContext, entry: AuditEntry) {
  const actor = entry.actor ?? {
    id: ctx.user?.id ?? null,
    name: ctx.user?.name ?? null,
    hospitalId: ctx.user?.hospitalId ?? null,
    branchId: ctx.user?.branchId ?? null,
  };
  return {
    hospitalId: actor.hospitalId,
    branchId: actor.branchId,
    userId: actor.id,
    userName: actor.name,
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId ?? null,
    patientId: entry.patientId ?? null,
    summary: entry.summary ?? null,
    changes: (entry.changes ?? undefined) as Prisma.InputJsonValue | undefined,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    requestId: ctx.requestId,
  };
}

export const auditService = {
  // Pass the transaction client when the change itself runs in a transaction, so the
  // change and its audit row are saved together or not at all.
  async record(ctx: RequestContext, entry: AuditEntry, db: Db = prisma) {
    await auditRepository.create(toRow(ctx, entry), db);
  },

  // Many rows in one insert, for a list or export that reads many patients at once.
  async recordMany(ctx: RequestContext, entries: AuditEntry[], db: Db = prisma) {
    if (entries.length === 0) return;
    await auditRepository.createMany(entries.map((entry) => toRow(ctx, entry)), db);
  },

  async list(ctx: AuthedContext, query: AuditLogQuery) {
    const { rows, total } = await auditRepository.list(ctx.user.hospitalId, query);
    return toPage(rows, total, query);
  },
};
