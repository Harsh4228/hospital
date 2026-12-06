import { readFileSync } from 'node:fs';
import { auditService, diffChanges } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { env } from '../../config/env.ts';
import { prisma } from '../../database/client.ts';
import type { SysadminAnnouncement, SysadminBackupRun } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { settingsService } from '../settings/index.ts';
import { sysadminRepository as repo } from './sysadmin.repository.ts';
import {
  BACKUP_STALE_HOURS,
  type CreateAnnouncementInput,
  type CreateBackupInput,
  type ListAnnouncementsQuery,
  type ListBackupsQuery,
  type UpdateAnnouncementInput,
} from './sysadmin.schemas.ts';

const HOUR = 3_600_000;
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });
const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });

// Read once: the version of the running API.
let appVersion: string | null = null;
function readAppVersion() {
  if (appVersion === null) {
    try {
      appVersion = (JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as { version?: string }).version ?? 'unknown';
    } catch {
      appVersion = 'unknown';
    }
  }
  return appVersion;
}

// Boolean outside-service switches (decision 0021). Only on/off, never a key or URL.
const EXTRA_SWITCHES = ['LAB_ANALYSER_IMPORT'];
export function serviceSwitches(source: Record<string, unknown> = env) {
  return Object.entries(source)
    .filter(([key, value]) => typeof value === 'boolean' && (key.endsWith('_ENABLED') || EXTRA_SWITCHES.includes(key)))
    .map(([key, value]) => ({ key, enabled: value as boolean }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

export type AnnouncementState = 'SCHEDULED' | 'ACTIVE' | 'ENDED';
export function announcementState(a: Pick<SysadminAnnouncement, 'startsAt' | 'endsAt'>, now: Date): AnnouncementState {
  if (a.startsAt > now) return 'SCHEDULED';
  if (a.endsAt && a.endsAt <= now) return 'ENDED';
  return 'ACTIVE';
}

function toAnnouncement(a: SysadminAnnouncement, now: Date, names: Map<string, string>) {
  return {
    id: a.id,
    kind: a.kind,
    title: a.title,
    message: a.message,
    severity: a.severity,
    startsAt: a.startsAt,
    endsAt: a.endsAt,
    audienceRoleKeys: a.audienceRoleKeys,
    state: announcementState(a, now),
    createdByName: a.createdBy ? (names.get(a.createdBy) ?? null) : null,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
    version: a.version,
  };
}

function toBackup(b: SysadminBackupRun, names: Map<string, string>) {
  return {
    id: b.id,
    ranAt: b.ranAt,
    type: b.type,
    status: b.status,
    sizeMb: b.sizeMb,
    location: b.location,
    note: b.note,
    recordedBy: { id: b.recordedBy, name: names.get(b.recordedBy) ?? null },
    createdAt: b.createdAt,
  };
}

async function presentAnnouncements(ctx: AuthedContext, rows: SysadminAnnouncement[]) {
  const names = await usersService.names(ctx, rows.map((r) => r.createdBy));
  const now = new Date();
  return rows.map((r) => toAnnouncement(r, now, names));
}

async function presentBackups(ctx: AuthedContext, rows: SysadminBackupRun[]) {
  const names = await usersService.names(ctx, rows.map((r) => r.recordedBy));
  return rows.map((r) => toBackup(r, names));
}

async function timed<T>(fn: () => Promise<T>) {
  const started = performance.now();
  try {
    const value = await fn();
    return { ok: true as const, value, latencyMs: Math.round(performance.now() - started) };
  } catch {
    return { ok: false as const, value: null, latencyMs: Math.round(performance.now() - started) };
  }
}

export const sysadminService = {
  // ---- Status ----------------------------------------------------------------------------------

  async status(ctx: AuthedContext) {
    const now = new Date();
    const [hospital, ping, migration] = await Promise.all([
      settingsService.getHospitalSummary(ctx.user.hospitalId),
      timed(() => repo.ping()),
      timed(() => repo.lastMigration()),
    ]);
    const [lastBackup, lastRestoreTest] = ping.ok ? await Promise.all([repo.lastSuccessfulBackup(ctx.user.hospitalId), repo.lastRestoreTest(ctx.user.hospitalId)]) : [null, null];
    const names = await usersService.names(ctx, [lastBackup?.recordedBy ?? null, lastRestoreTest?.recordedBy ?? null]);
    const backupAgeHours = lastBackup ? Math.floor((now.getTime() - lastBackup.ranAt.getTime()) / HOUR) : null;
    return {
      app: { version: readAppVersion(), node: process.version, environment: env.NODE_ENV, uptimeSeconds: Math.round(process.uptime()) },
      serverTime: now,
      timezone: hospital.timezone,
      database: { reachable: ping.ok, latencyMs: ping.ok ? ping.latencyMs : null },
      lastMigration: migration.value ? { name: migration.value.name, appliedAt: migration.value.finishedAt } : null,
      // The API has no Redis client yet (background jobs come later).
      redis: { configured: false, reachable: null },
      switches: serviceSwitches(),
      backups: {
        lastSuccessful: lastBackup ? toBackup(lastBackup, names) : null,
        lastRestoreTest: lastRestoreTest ? toBackup(lastRestoreTest, names) : null,
        // No successful backup, or the last one is older than a day.
        stale: backupAgeHours === null || backupAgeHours >= BACKUP_STALE_HOURS,
        staleAfterHours: BACKUP_STALE_HOURS,
      },
    };
  },

  // ---- Announcements ---------------------------------------------------------------------------

  async listAnnouncements(ctx: AuthedContext, query: ListAnnouncementsQuery) {
    const { rows, total } = await repo.listAnnouncements(ctx.user.hospitalId, query, new Date());
    return toPage(await presentAnnouncements(ctx, rows), total, query);
  },

  async getAnnouncement(ctx: AuthedContext, id: string) {
    const row = await repo.findAnnouncement(ctx.user.hospitalId, id);
    if (!row) throw notFound('Announcement');
    return (await presentAnnouncements(ctx, [row]))[0]!;
  },

  // What the logged-in user should see now: for everyone, or for one of their roles.
  async activeAnnouncements(ctx: AuthedContext) {
    const me = await usersService.get(ctx, ctx.user.id);
    const roleKeys = me.roles.map((r) => r.key);
    const now = new Date();
    const rows = await repo.activeAnnouncements(ctx.user.hospitalId, roleKeys, now);
    return rows.map((a) => ({ id: a.id, kind: a.kind, title: a.title, message: a.message, severity: a.severity, startsAt: a.startsAt, endsAt: a.endsAt }));
  },

  async createAnnouncement(ctx: AuthedContext, input: CreateAnnouncementInput) {
    const row = await prisma.$transaction(async (tx) => {
      const created = await repo.createAnnouncement(
        {
          ...scope(ctx),
          ...stamp(ctx),
          kind: input.kind,
          title: input.title,
          message: input.message,
          severity: input.severity,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          audienceRoleKeys: [...new Set(input.audienceRoleKeys)],
        },
        tx,
      );
      await auditService.record(ctx, { action: 'create', entity: 'sysadmin_announcement', entityId: created.id, summary: `Posted ${input.kind === 'MAINTENANCE' ? 'maintenance notice' : 'announcement'} "${input.title}"` }, tx);
      return created;
    });
    return (await presentAnnouncements(ctx, [row]))[0]!;
  },

  async updateAnnouncement(ctx: AuthedContext, id: string, input: UpdateAnnouncementInput) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await repo.findAnnouncement(ctx.user.hospitalId, id, tx);
      if (!before) throw notFound('Announcement');
      assertVersion('announcement', before, input.version);
      const after = await repo.updateAnnouncement(
        id,
        {
          kind: input.kind,
          title: input.title,
          message: input.message,
          severity: input.severity,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          audienceRoleKeys: [...new Set(input.audienceRoleKeys)],
          updatedBy: ctx.user.id,
        },
        input.version,
        tx,
      );
      const changes = diffChanges(before, after, ['kind', 'title', 'message', 'severity', 'startsAt', 'endsAt', 'audienceRoleKeys'] as const);
      await auditService.record(ctx, { action: 'update', entity: 'sysadmin_announcement', entityId: id, summary: `Edited announcement "${after.title}"`, changes }, tx);
      return after;
    });
    return (await presentAnnouncements(ctx, [row]))[0]!;
  },

  // Ends it now: the banner goes away for everyone.
  async endAnnouncement(ctx: AuthedContext, id: string, version: number) {
    const now = new Date();
    const row = await prisma.$transaction(async (tx) => {
      const before = await repo.findAnnouncement(ctx.user.hospitalId, id, tx);
      if (!before) throw notFound('Announcement');
      assertVersion('announcement', before, version);
      if (announcementState(before, now) === 'ENDED') throw businessRule('ALREADY_ENDED', 'This announcement has already ended.');
      // A scheduled one that is ended before it starts never shows.
      const endsAt = before.startsAt > now ? before.startsAt : now;
      const after = await repo.updateAnnouncement(id, { endsAt, updatedBy: ctx.user.id }, version, tx);
      await auditService.record(ctx, { action: 'update', entity: 'sysadmin_announcement', entityId: id, summary: `Ended announcement "${before.title}"` }, tx);
      return after;
    });
    return (await presentAnnouncements(ctx, [row]))[0]!;
  },

  async deleteAnnouncement(ctx: AuthedContext, id: string, version: number) {
    await prisma.$transaction(async (tx) => {
      const before = await repo.findAnnouncement(ctx.user.hospitalId, id, tx);
      if (!before) throw notFound('Announcement');
      assertVersion('announcement', before, version);
      await repo.updateAnnouncement(id, { deletedAt: new Date(), updatedBy: ctx.user.id }, version, tx);
      await auditService.record(ctx, { action: 'delete', entity: 'sysadmin_announcement', entityId: id, summary: `Deleted announcement "${before.title}"` }, tx);
    });
  },

  // ---- Backups ---------------------------------------------------------------------------------

  async listBackups(ctx: AuthedContext, query: ListBackupsQuery) {
    const { rows, total } = await repo.listBackups(ctx.user.hospitalId, query);
    return toPage(await presentBackups(ctx, rows), total, query);
  },

  async recordBackup(ctx: AuthedContext, input: CreateBackupInput) {
    if (input.ranAt.getTime() > Date.now() + 5 * 60_000) throw businessRule('INVALID_DATE', 'The backup time is in the future.');
    const row = await prisma.$transaction(async (tx) => {
      const created = await repo.createBackup(
        {
          ...scope(ctx),
          ...stamp(ctx),
          ranAt: input.ranAt,
          type: input.type,
          status: input.status,
          sizeMb: input.sizeMb,
          location: input.location,
          note: input.note,
          recordedBy: ctx.user.id,
        },
        tx,
      );
      await auditService.record(ctx, { action: 'create', entity: 'sysadmin_backup_run', entityId: created.id, summary: `Recorded ${input.type.toLowerCase().replace('_', ' ')} backup run: ${input.status.toLowerCase()}` }, tx);
      return created;
    });
    return (await presentBackups(ctx, [row]))[0]!;
  },
};
