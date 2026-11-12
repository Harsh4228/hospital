import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockDbModule } from '../../test/mock-db.ts';
import { makeCtx } from '../../test/context.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() }, diffChanges: vi.fn() }));
vi.mock('../settings/index.ts', () => ({ settingsService: { getHospitalSummary: vi.fn() } }));
vi.mock('./auth.repository.ts', () => ({
  authRepository: {
    findUserForLogin: vi.fn(),
    findUserWithHash: vi.fn(),
    findUser: vi.fn(),
    updateUser: vi.fn(),
    addFailedLogin: vi.fn(),
    createRefreshToken: vi.fn(),
    findRefreshToken: vi.fn(),
    revokeRefreshToken: vi.fn(),
    revokeFamily: vi.fn(),
    revokeAllForUser: vi.fn(),
  },
}));
vi.mock('./session-cache.ts', () => ({ forgetUser: vi.fn(), forgetSessions: vi.fn() }));
vi.mock('./passwords.ts', async () => ({
  temporaryPasswordExpiresAt: (await vi.importActual<typeof import('./passwords.ts')>('./passwords.ts')).temporaryPasswordExpiresAt,
  verifyPassword: vi.fn(),
  hashPassword: vi.fn(async () => 'new-hash'),
}));

const { authService } = await import('./auth.service.ts');
const { authRepository: repo } = await import('./auth.repository.ts');
const { verifyPassword } = await import('./passwords.ts');
const { auditService } = await import('../../audit/index.ts');
const { settingsService } = await import('../settings/index.ts');

const ctx = { requestId: 'r1', ip: '127.0.0.1', userAgent: 'vitest', user: null, sessionId: null };

function user(overrides: Record<string, unknown> = {}) {
  return {
    id: 'u1',
    hospitalId: 'h1',
    branchId: 'b1',
    email: 'nurse@hospital.local',
    fullName: 'Priya Nair',
    passwordHash: 'hash',
    failedLoginCount: 0,
    lockedUntil: null,
    isActive: true,
    mustChangePassword: false,
    passwordChangedAt: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    role: { id: 'r1', key: 'nurse', name: 'Nurse' },
    ...overrides,
  };
}

beforeEach(() => {
  vi.mocked(settingsService.getHospitalSummary).mockResolvedValue({ sessionIdleMinutes: 30 } as never);
  vi.mocked(repo.updateUser).mockResolvedValue({} as never);
  vi.mocked(repo.createRefreshToken).mockResolvedValue({} as never);
});

describe('authService.login', () => {
  it('rejects an unknown email with the same error as a wrong password', async () => {
    vi.mocked(repo.findUserForLogin).mockResolvedValue(null);
    vi.mocked(verifyPassword).mockResolvedValue(false);

    await expect(authService.login(ctx, { email: 'nobody@x.in', password: 'x' })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(verifyPassword).toHaveBeenCalledWith('x', null);
    expect(auditService.record).toHaveBeenCalledWith(ctx, expect.objectContaining({ action: 'login_failed' }));
  });

  it('counts a wrong password in the database and locks on the count it returns', async () => {
    // The row read at login says 1, but a parallel attempt has already raised it to 4.
    vi.mocked(repo.findUserForLogin).mockResolvedValue(user({ failedLoginCount: 1 }) as never);
    vi.mocked(verifyPassword).mockResolvedValue(false);
    vi.mocked(repo.addFailedLogin).mockResolvedValueOnce(5);

    await expect(authService.login(ctx, { email: 'nurse@hospital.local', password: 'wrong' })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(repo.addFailedLogin).toHaveBeenCalledWith('u1');
    const update = vi.mocked(repo.updateUser).mock.calls[0]![1];
    expect(update.failedLoginCount).toBe(0);
    expect(update.lockedUntil).toBeInstanceOf(Date);
  });

  it('does not lock below the limit', async () => {
    vi.mocked(repo.findUserForLogin).mockResolvedValue(user() as never);
    vi.mocked(verifyPassword).mockResolvedValue(false);
    vi.mocked(repo.addFailedLogin).mockResolvedValueOnce(2);
    await expect(authService.login(ctx, { email: 'nurse@hospital.local', password: 'wrong' })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(repo.updateUser).not.toHaveBeenCalled();
  });

  it('refuses a locked account even with the right password', async () => {
    vi.mocked(repo.findUserForLogin).mockResolvedValue(user({ lockedUntil: new Date(Date.now() + 60_000) }) as never);
    vi.mocked(verifyPassword).mockResolvedValue(true);

    await expect(authService.login(ctx, { email: 'nurse@hospital.local', password: 'right' })).rejects.toMatchObject({ code: 'ACCOUNT_LOCKED' });
    expect(repo.createRefreshToken).not.toHaveBeenCalled();
  });

  it('refuses a deactivated account', async () => {
    vi.mocked(repo.findUserForLogin).mockResolvedValue(user({ isActive: false }) as never);
    vi.mocked(verifyPassword).mockResolvedValue(true);

    await expect(authService.login(ctx, { email: 'nurse@hospital.local', password: 'right' })).rejects.toMatchObject({ code: 'ACCOUNT_DISABLED' });
  });

  it('refuses a temporary password older than the limit', async () => {
    const issued = new Date(Date.now() - 73 * 3_600_000);
    vi.mocked(repo.findUserForLogin).mockResolvedValue(user({ mustChangePassword: true, passwordChangedAt: issued }) as never);
    vi.mocked(verifyPassword).mockResolvedValue(true);

    await expect(authService.login(ctx, { email: 'nurse@hospital.local', password: 'right' })).rejects.toMatchObject({ code: 'TEMPORARY_PASSWORD_EXPIRED' });
    expect(repo.createRefreshToken).not.toHaveBeenCalled();
  });

  it('accepts a fresh temporary password', async () => {
    vi.mocked(repo.findUserForLogin).mockResolvedValue(user({ mustChangePassword: true, passwordChangedAt: new Date() }) as never);
    vi.mocked(verifyPassword).mockResolvedValue(true);
    await expect(authService.login(ctx, { email: 'nurse@hospital.local', password: 'right' })).resolves.toMatchObject({ userId: 'u1' });
  });

  it('issues tokens, resets the failure count and audits the login', async () => {
    vi.mocked(repo.findUserForLogin).mockResolvedValue(user({ failedLoginCount: 2 }) as never);
    vi.mocked(verifyPassword).mockResolvedValue(true);

    const session = await authService.login(ctx, { email: 'nurse@hospital.local', password: 'right' });

    expect(session.accessToken).toEqual(expect.any(String));
    expect(session.refreshToken).toEqual(expect.any(String));
    expect(vi.mocked(repo.updateUser).mock.calls[0]![1]).toMatchObject({ failedLoginCount: 0, lockedUntil: null });
    // Only the hash of the refresh token is stored.
    const stored = vi.mocked(repo.createRefreshToken).mock.calls[0]![0];
    expect(stored.tokenHash).not.toBe(session.refreshToken);
    expect(auditService.record).toHaveBeenCalledWith(ctx, expect.objectContaining({ action: 'login' }), expect.anything());
  });
});

describe('authService.refresh', () => {
  const stored = (overrides: Record<string, unknown> = {}) => ({
    id: 't1',
    userId: 'u1',
    familyId: 'f1',
    expiresAt: new Date(Date.now() + 3_600_000),
    createdAt: new Date(),
    revokedAt: null,
    ...overrides,
  });

  it('rotates a valid token and keeps the session end', async () => {
    const token = stored();
    vi.mocked(repo.findRefreshToken).mockResolvedValue(token as never);
    vi.mocked(repo.findUserWithHash).mockResolvedValue(user() as never);

    const session = await authService.refresh(ctx, 'raw-token');

    expect(repo.revokeRefreshToken).toHaveBeenCalledWith('t1', expect.anything());
    expect(session.sessionExpiresAt).toEqual(token.expiresAt);
    expect(vi.mocked(repo.createRefreshToken).mock.calls[0]![0]).toMatchObject({ familyId: 'f1', expiresAt: token.expiresAt });
  });

  it('ends a session idle for longer than the hospital allows', async () => {
    vi.mocked(repo.findRefreshToken).mockResolvedValue(stored({ createdAt: new Date(Date.now() - 50 * 60_000) }) as never);
    vi.mocked(repo.findUserWithHash).mockResolvedValue(user() as never);
    vi.mocked(settingsService.getHospitalSummary).mockResolvedValue({ sessionIdleMinutes: 30 } as never);

    await expect(authService.refresh(ctx, 'raw-token')).rejects.toMatchObject({ code: 'SESSION_IDLE' });
    expect(repo.revokeFamily).toHaveBeenCalledWith('f1');
    expect(repo.createRefreshToken).not.toHaveBeenCalled();
  });

  it('ends the whole session when an old token is reused', async () => {
    vi.mocked(repo.findRefreshToken).mockResolvedValue(stored({ revokedAt: new Date(Date.now() - 5 * 60_000) }) as never);

    await expect(authService.refresh(ctx, 'raw-token')).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
    expect(repo.revokeFamily).toHaveBeenCalledWith('f1');
    expect(repo.createRefreshToken).not.toHaveBeenCalled();
  });

  it('allows a token revoked seconds ago, for two tabs refreshing at once', async () => {
    vi.mocked(repo.findRefreshToken).mockResolvedValue(stored({ revokedAt: new Date(Date.now() - 2_000) }) as never);
    vi.mocked(repo.findUserWithHash).mockResolvedValue(user() as never);

    await expect(authService.refresh(ctx, 'raw-token')).resolves.toMatchObject({ accessToken: expect.any(String) });
    expect(repo.revokeFamily).not.toHaveBeenCalled();
  });

  it('rejects an expired session', async () => {
    vi.mocked(repo.findRefreshToken).mockResolvedValue(stored({ expiresAt: new Date(Date.now() - 1) }) as never);
    await expect(authService.refresh(ctx, 'raw-token')).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
  });

  it('rejects when the user was deactivated', async () => {
    vi.mocked(repo.findRefreshToken).mockResolvedValue(stored() as never);
    vi.mocked(repo.findUserWithHash).mockResolvedValue(user({ isActive: false }) as never);

    await expect(authService.refresh(ctx, 'raw-token')).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
    expect(repo.revokeFamily).toHaveBeenCalledWith('f1');
  });
});

describe('authService.changePassword', () => {
  it('rejects a wrong current password', async () => {
    vi.mocked(repo.findUserWithHash).mockResolvedValue(user() as never);
    vi.mocked(verifyPassword).mockResolvedValue(false);

    await expect(
      authService.changePassword(makeCtx(), { currentPassword: 'wrong', newPassword: 'NewPassword1' }, undefined),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('saves the new password and logs out other devices only', async () => {
    vi.mocked(repo.findUserWithHash).mockResolvedValue(user() as never);
    vi.mocked(verifyPassword).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    vi.mocked(repo.findRefreshToken).mockResolvedValue({ familyId: 'current-family' } as never);

    await authService.changePassword(makeCtx(), { currentPassword: 'old', newPassword: 'NewPassword1' }, 'raw-token');

    expect(vi.mocked(repo.updateUser).mock.calls[0]![1]).toMatchObject({ passwordHash: 'new-hash', mustChangePassword: false });
    expect(repo.revokeAllForUser).toHaveBeenCalledWith('u1', 'current-family', expect.anything());
  });
});
