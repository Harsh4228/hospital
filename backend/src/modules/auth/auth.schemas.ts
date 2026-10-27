import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { booleanQuery, paginationQuery, sortQuery } from '../../common/pagination.ts';
import { optionalPhoneSchema } from '../../common/phone.ts';
import { passwordPolicy } from './passwords.ts';

const email = z
  .email('Enter a valid email address')
  .max(160)
  .transform((value) => value.toLowerCase());

// One or more roles; a user's permissions are the union of all of them.
const roleIds = z
  .array(z.uuid())
  .min(1, 'Choose at least one role')
  .max(10)
  .transform((ids) => [...new Set(ids)]);

export const loginBody = z.object({
  email,
  // Not the policy: old passwords that predate a rule change must still log in.
  password: z.string().min(1, 'Enter your password').max(128),
});

export const changePasswordBody = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordPolicy,
});

export const USER_STATUSES = ['active', 'locked', 'password_pending', 'deactivated'] as const;

export const listUsersQuery = paginationQuery.extend({
  roleId: z.uuid().optional(),
  isActive: booleanQuery,
  status: z.enum(USER_STATUSES).optional(),
  sort: sortQuery(['fullName', 'email', 'lastLoginAt']),
});

export const createUserBody = z.object({
  email,
  fullName: z.string().trim().min(1).max(120),
  phone: optionalPhoneSchema,
  roleIds: roleIds,
  // Left out: the API generates one and returns it once.
  temporaryPassword: passwordPolicy.optional(),
});

export const updateUserBody = z.object({
  email: email.optional(),
  fullName: z.string().trim().min(1).max(120).optional(),
  phone: optionalPhoneSchema.optional(),
  roleIds: roleIds.optional(),
  isActive: z.boolean().optional(),
  version,
});

export const resetPasswordBody = z.object({
  // Left out: the API generates one and returns it once.
  temporaryPassword: passwordPolicy.optional(),
});

export const sessionParams = z.object({ sessionId: z.uuid('Invalid session id') });
export const userSessionParams = z.object({ id: z.uuid(), sessionId: z.uuid('Invalid session id') });

export const updateRolePermissionsBody = z.object({
  permissions: z.array(z.string().max(64)).max(500),
  version,
});

export type LoginInput = z.infer<typeof loginBody>;
export type ChangePasswordInput = z.infer<typeof changePasswordBody>;
export type ListUsersQuery = z.infer<typeof listUsersQuery>;
export type CreateUserInput = z.infer<typeof createUserBody>;
export type UpdateUserInput = z.infer<typeof updateUserBody>;
