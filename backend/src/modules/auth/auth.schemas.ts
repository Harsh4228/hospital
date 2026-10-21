import { z } from 'zod';
import { booleanQuery, paginationQuery } from '../../common/pagination.ts';
import { passwordPolicy } from './passwords.ts';

const email = z
  .email('Enter a valid email address')
  .max(160)
  .transform((value) => value.toLowerCase());

export const loginBody = z.object({
  email,
  // Not the policy: old passwords that predate a rule change must still log in.
  password: z.string().min(1, 'Enter your password').max(128),
});

export const changePasswordBody = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordPolicy,
});

export const listUsersQuery = paginationQuery.extend({
  roleId: z.uuid().optional(),
  isActive: booleanQuery,
});

export const createUserBody = z.object({
  email,
  fullName: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(20).nullish().transform((value) => value || null),
  roleId: z.uuid(),
  temporaryPassword: passwordPolicy,
});

export const updateUserBody = z.object({
  email: email.optional(),
  fullName: z.string().trim().min(1).max(120).optional(),
  phone: z.string().trim().max(20).nullable().transform((value) => value || null).optional(),
  roleId: z.uuid().optional(),
  isActive: z.boolean().optional(),
});

export const resetPasswordBody = z.object({
  temporaryPassword: passwordPolicy,
});

export const updateRolePermissionsBody = z.object({
  permissions: z.array(z.string().max(64)).max(500),
});

export type LoginInput = z.infer<typeof loginBody>;
export type ChangePasswordInput = z.infer<typeof changePasswordBody>;
export type ListUsersQuery = z.infer<typeof listUsersQuery>;
export type CreateUserInput = z.infer<typeof createUserBody>;
export type UpdateUserInput = z.infer<typeof updateUserBody>;
