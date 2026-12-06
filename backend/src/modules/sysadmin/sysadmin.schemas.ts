import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { paginationQuery, sortQuery } from '../../common/pagination.ts';

export const ANNOUNCEMENT_KINDS = ['GENERAL', 'MAINTENANCE'] as const;
export const SEVERITIES = ['INFO', 'WARNING', 'CRITICAL'] as const;
export const BACKUP_TYPES = ['FULL', 'INCREMENTAL', 'RESTORE_TEST'] as const;
export const BACKUP_STATUSES = ['SUCCESS', 'FAILED'] as const;

// A successful backup older than this shows a warning on the status page.
export const BACKUP_STALE_HOURS = 24;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

export const idParams = z.object({ id: z.uuid() });

// ---- Announcements -----------------------------------------------------------------------------

export const ANNOUNCEMENT_STATES = ['ACTIVE', 'SCHEDULED', 'ENDED'] as const;

export const listAnnouncementsQuery = paginationQuery.extend({
  kind: z.enum(ANNOUNCEMENT_KINDS).optional(),
  state: z.enum(ANNOUNCEMENT_STATES).optional(),
  sort: sortQuery(['startsAt', 'createdAt']),
});

const announcementFields = {
  kind: z.enum(ANNOUNCEMENT_KINDS).default('GENERAL'),
  title: z.string().trim().min(2, 'Enter a title').max(120),
  message: z.string().trim().min(2, 'Enter the message').max(2000),
  severity: z.enum(SEVERITIES),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date().nullish().transform((v) => v ?? null),
  audienceRoleKeys: z.array(z.string().trim().min(1).max(64)).max(50).default([]),
};

const endsAfterStart = (v: { startsAt: Date; endsAt: Date | null }) => !v.endsAt || v.endsAt > v.startsAt;
const endsAfterStartIssue = { message: 'The end must be after the start', path: ['endsAt'] };

export const createAnnouncementBody = z.object(announcementFields).refine(endsAfterStart, endsAfterStartIssue);
export const updateAnnouncementBody = z.object({ ...announcementFields, version }).refine(endsAfterStart, endsAfterStartIssue);
export const versionBody = z.object({ version });
// DELETE carries the version in the query string.
export const versionQuery = z.object({ version: z.coerce.number().int().positive() });

export type ListAnnouncementsQuery = z.infer<typeof listAnnouncementsQuery>;
export type CreateAnnouncementInput = z.infer<typeof createAnnouncementBody>;
export type UpdateAnnouncementInput = z.infer<typeof updateAnnouncementBody>;

// ---- Backups -----------------------------------------------------------------------------------

export const listBackupsQuery = paginationQuery.extend({
  type: z.enum(BACKUP_TYPES).optional(),
  status: z.enum(BACKUP_STATUSES).optional(),
  sort: sortQuery(['ranAt']),
});

export const createBackupBody = z.object({
  ranAt: z.coerce.date(),
  type: z.enum(BACKUP_TYPES),
  status: z.enum(BACKUP_STATUSES),
  sizeMb: z.number().int().min(0).max(100_000_000).nullish().transform((v) => v ?? null),
  location: optionalText(300),
  note: optionalText(1000),
});

export type ListBackupsQuery = z.infer<typeof listBackupsQuery>;
export type CreateBackupInput = z.infer<typeof createBackupBody>;
