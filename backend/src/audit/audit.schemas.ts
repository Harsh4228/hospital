import { z } from 'zod';
import { paginationQuery, sortQuery } from '../common/pagination.ts';

export const AUDIT_ACTIONS = [
  'read',
  'create',
  'update',
  'delete',
  'deactivate',
  'reactivate',
  'login',
  'login_failed',
  'logout',
  'password_change',
  'password_reset',
  'permissions_change',
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const auditLogQuery = paginationQuery.extend({
  userId: z.uuid().optional(),
  action: z.enum(AUDIT_ACTIONS).optional(),
  entity: z.string().max(64).optional(),
  entityId: z.string().max(64).optional(),
  patientId: z.uuid().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  sort: sortQuery(['occurredAt']),
});

export type AuditLogQuery = z.infer<typeof auditLogQuery>;
