import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule, tx } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() }, diffChanges: vi.fn(() => null) }));
vi.mock('../settings/index.ts', () => ({
  settingsService: { getHospitalSummary: vi.fn(async () => ({ name: 'City Hospital', timezone: 'Asia/Kolkata' })) },
}));
vi.mock('../auth/index.ts', () => ({
  usersService: {
    names: vi.fn(async () => new Map([['00000000-0000-7000-8000-0000000000a1', 'Test Admin']])),
    get: vi.fn(async () => ({ id: 'u', roles: [{ id: 'r1', key: 'nurse', name: 'Nurse', isSystem: false }] })),
  },
}));
vi.mock('./sysadmin.repository.ts', () => ({
  sysadminRepository: {
    ping: vi.fn(async () => undefined),
    lastMigration: vi.fn(async () => ({ name: '20261206580000_sysadmin', finishedAt: new Date('2026-12-06T00:00:00Z') })),
    lastSuccessfulBackup: vi.fn(async () => null),
    lastRestoreTest: vi.fn(async () => null),
    createAnnouncement: vi.fn(),
    findAnnouncement: vi.fn(),
    updateAnnouncement: vi.fn(),
    listAnnouncements: vi.fn(),
    activeAnnouncements: vi.fn(async () => []),
    createBackup: vi.fn(),
    listBackups: vi.fn(),
  },
}));

const { sysadminService, serviceSwitches, announcementState } = await import('./sysadmin.service.ts');
const { sysadminRepository: repo } = await import('./sysadmin.repository.ts');
const { auditService } = await import('../../audit/index.ts');

const ctx = makeCtx(['sysadmin.read', 'sysadmin.announcements.manage', 'sysadmin.backups.manage']);
const HOUR = 3_600_000;

function announcement(overrides: Record<string, unknown> = {}) {
  const now = Date.now();
  return {
    id: 'ann-1',
    hospitalId: ctx.user.hospitalId,
    branchId: ctx.user.branchId,
    kind: 'GENERAL',
    title: 'Lab system slow',
    message: 'Results may take longer this morning.',
    severity: 'WARNING',
    startsAt: new Date(now - HOUR),
    endsAt: null,
    audienceRoleKeys: [],
    version: 3,
    createdAt: new Date(now - HOUR),
    updatedAt: new Date(now - HOUR),
    createdBy: ctx.user.id,
    updatedBy: ctx.user.id,
    deletedAt: null,
    ...overrides,
  };
}

function backup(overrides: Record<string, unknown> = {}) {
  return {
    id: 'bk-1',
    hospitalId: ctx.user.hospitalId,
    branchId: ctx.user.branchId,
    ranAt: new Date(Date.now() - 2 * HOUR),
    type: 'FULL',
    status: 'SUCCESS',
    sizeMb: 2048,
    location: 's3://backups/nightly',
    note: null,
    recordedBy: ctx.user.id,
    createdAt: new Date(),
    updatedAt: new Date(),
    createdBy: ctx.user.id,
    updatedBy: ctx.user.id,
    ...overrides,
  };
}

beforeEach(() => {
  vi.mocked(repo.ping).mockResolvedValue(undefined);
  vi.mocked(repo.lastSuccessfulBackup).mockResolvedValue(null);
  vi.mocked(repo.lastRestoreTest).mockResolvedValue(null);
});

describe('serviceSwitches', () => {
  it('lists only boolean switches, never secrets or URLs', () => {
    const switches = serviceSwitches({ ABDM_ENABLED: true, AI_FEATURES_ENABLED: false, ANTHROPIC_API_KEY: 'sk-secret', PACS_VIEWER_URL: 'https://x', LAB_ANALYSER_IMPORT: false, COOKIE_SECURE: true });
    expect(switches).toEqual([
      { key: 'ABDM_ENABLED', enabled: true },
      { key: 'AI_FEATURES_ENABLED', enabled: false },
      { key: 'LAB_ANALYSER_IMPORT', enabled: false },
    ]);
  });
});

describe('announcementState', () => {
  const now = new Date('2026-12-06T10:00:00Z');
  it('is scheduled, active or ended by its window', () => {
    expect(announcementState({ startsAt: new Date('2026-12-06T11:00:00Z'), endsAt: null }, now)).toBe('SCHEDULED');
    expect(announcementState({ startsAt: new Date('2026-12-06T09:00:00Z'), endsAt: null }, now)).toBe('ACTIVE');
    expect(announcementState({ startsAt: new Date('2026-12-06T08:00:00Z'), endsAt: new Date('2026-12-06T09:00:00Z') }, now)).toBe('ENDED');
  });
});

describe('status', () => {
  it('reports the database, last migration, and warns when there is no backup', async () => {
    const s = await sysadminService.status(ctx);
    expect(s.database.reachable).toBe(true);
    expect(s.lastMigration?.name).toBe('20261206580000_sysadmin');
    expect(s.timezone).toBe('Asia/Kolkata');
    expect(s.redis).toEqual({ configured: false, reachable: null });
    expect(s.backups.stale).toBe(true);
    expect(s.switches.every((x) => typeof x.enabled === 'boolean')).toBe(true);
  });

  it('does not warn for a backup from two hours ago', async () => {
    vi.mocked(repo.lastSuccessfulBackup).mockResolvedValue(backup() as never);
    const s = await sysadminService.status(ctx);
    expect(s.backups.stale).toBe(false);
    expect(s.backups.lastSuccessful?.recordedBy.name).toBe('Test Admin');
  });

  it('warns for a backup older than 24 hours', async () => {
    vi.mocked(repo.lastSuccessfulBackup).mockResolvedValue(backup({ ranAt: new Date(Date.now() - 25 * HOUR) }) as never);
    expect((await sysadminService.status(ctx)).backups.stale).toBe(true);
  });

  it('says the database is unreachable instead of failing', async () => {
    vi.mocked(repo.ping).mockRejectedValue(new Error('down'));
    const s = await sysadminService.status(ctx);
    expect(s.database).toEqual({ reachable: false, latencyMs: null });
    expect(repo.lastSuccessfulBackup).not.toHaveBeenCalled();
  });
});

describe('announcements', () => {
  it('creates one with unique role keys and audits it', async () => {
    vi.mocked(repo.createAnnouncement).mockResolvedValue(announcement({ audienceRoleKeys: ['nurse'] }) as never);
    const startsAt = new Date();
    const a = await sysadminService.createAnnouncement(ctx, { kind: 'GENERAL', title: 'Lab system slow', message: 'Results may take longer.', severity: 'WARNING', startsAt, endsAt: null, audienceRoleKeys: ['nurse', 'nurse'] });
    expect(repo.createAnnouncement).toHaveBeenCalledWith(expect.objectContaining({ audienceRoleKeys: ['nurse'], hospitalId: ctx.user.hospitalId, createdBy: ctx.user.id }), tx);
    expect(auditService.record).toHaveBeenCalledWith(ctx, expect.objectContaining({ action: 'create', entity: 'sysadmin_announcement' }), tx);
    expect(a.state).toBe('ACTIVE');
  });

  it('refuses an edit with a stale version', async () => {
    vi.mocked(repo.findAnnouncement).mockResolvedValue(announcement() as never);
    await expect(
      sysadminService.updateAnnouncement(ctx, 'ann-1', { kind: 'GENERAL', title: 'x y', message: 'x y', severity: 'INFO', startsAt: new Date(), endsAt: null, audienceRoleKeys: [], version: 2 }),
    ).rejects.toMatchObject({ code: 'STALE_RECORD' });
    expect(repo.updateAnnouncement).not.toHaveBeenCalled();
  });

  it('ends a live announcement now', async () => {
    vi.mocked(repo.findAnnouncement).mockResolvedValue(announcement() as never);
    vi.mocked(repo.updateAnnouncement).mockImplementation(async (_id, data) => announcement({ endsAt: data.endsAt, version: 4 }) as never);
    const a = await sysadminService.endAnnouncement(ctx, 'ann-1', 3);
    expect(a.state).toBe('ENDED');
  });

  it('refuses to end one that already ended', async () => {
    vi.mocked(repo.findAnnouncement).mockResolvedValue(announcement({ endsAt: new Date(Date.now() - 1000) }) as never);
    await expect(sysadminService.endAnnouncement(ctx, 'ann-1', 3)).rejects.toMatchObject({ code: 'ALREADY_ENDED' });
  });

  it('soft-deletes', async () => {
    vi.mocked(repo.findAnnouncement).mockResolvedValue(announcement() as never);
    vi.mocked(repo.updateAnnouncement).mockResolvedValue(announcement() as never);
    await sysadminService.deleteAnnouncement(ctx, 'ann-1', 3);
    expect(repo.updateAnnouncement).toHaveBeenCalledWith('ann-1', expect.objectContaining({ deletedAt: expect.any(Date) }), 3, tx);
    expect(auditService.record).toHaveBeenCalledWith(ctx, expect.objectContaining({ action: 'delete' }), tx);
  });

  it('matches active announcements by the user role keys', async () => {
    vi.mocked(repo.activeAnnouncements).mockResolvedValue([announcement()] as never);
    const rows = await sysadminService.activeAnnouncements(ctx);
    expect(repo.activeAnnouncements).toHaveBeenCalledWith(ctx.user.hospitalId, ['nurse'], expect.any(Date));
    expect(rows[0]).not.toHaveProperty('audienceRoleKeys');
  });
});

describe('backups', () => {
  it('records a run and audits it', async () => {
    vi.mocked(repo.createBackup).mockResolvedValue(backup() as never);
    const b = await sysadminService.recordBackup(ctx, { ranAt: new Date(), type: 'FULL', status: 'SUCCESS', sizeMb: 2048, location: 's3://backups/nightly', note: null });
    expect(repo.createBackup).toHaveBeenCalledWith(expect.objectContaining({ recordedBy: ctx.user.id }), tx);
    expect(auditService.record).toHaveBeenCalledWith(ctx, expect.objectContaining({ entity: 'sysadmin_backup_run' }), tx);
    expect(b.sizeMb).toBe(2048);
  });

  it('refuses a run in the future', async () => {
    await expect(sysadminService.recordBackup(ctx, { ranAt: new Date(Date.now() + 2 * HOUR), type: 'FULL', status: 'SUCCESS', sizeMb: null, location: null, note: null })).rejects.toMatchObject({ code: 'INVALID_DATE' });
  });
});
