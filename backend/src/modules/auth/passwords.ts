import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { env } from '../../config/env.ts';

const COST = 12;

// Compared against when the email is unknown, so a wrong email takes as long as a wrong password.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', COST);

export const passwordPolicy = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(128, 'Use at most 128 characters')
  .refine((value) => /[A-Za-z]/.test(value) && /\d/.test(value), 'Use at least one letter and one number');

export function hashPassword(password: string) {
  return bcrypt.hash(password, COST);
}

export function verifyPassword(password: string, hash: string | null) {
  return bcrypt.compare(password, hash ?? DUMMY_HASH);
}

// When a temporary password stops working, or null when the user has chosen their own.
// Accounts created before passwordChangedAt was set on creation fall back to createdAt.
export function temporaryPasswordExpiresAt(user: { mustChangePassword: boolean; passwordChangedAt: Date | null; createdAt: Date }) {
  if (!user.mustChangePassword) return null;
  const issued = user.passwordChangedAt ?? user.createdAt;
  return new Date(issued.getTime() + env.TEMPORARY_PASSWORD_TTL_HOURS * 3_600_000);
}
