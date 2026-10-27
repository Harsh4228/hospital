import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_ID, HOSPITAL_ID, makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() }, diffChanges: vi.fn(() => ({ isActive: { from: true, to: false } })) }));
vi.mock('./auth.repository.ts', () => ({
  authRepository: {
    findUser: vi.fn(),
    findRoles: vi.fn(),
    createUser: vi.fn(),
    updateUser: vi.fn(),
    setUserRoles: vi.fn(),
    revokeSession: vi.fn(),
    countActiveUsersWithRole: vi.fn(),
    lockRole: vi.fn(),
    revokeAllForUser: vi.fn(),
  },
}));
vi.mock('./passwords.ts', async () => ({ ...(await vi.importActual<object>('./passwords.ts')), hashPassword: vi.fn(async () => 'hash') }));

const { usersService } = await import('./users.service.ts');
const { passwordPolicy } = await import('./passwords.ts');
const { authRepository: repo } = await import('./auth.repository.ts');

const ADMIN_ROLE = { id: 'role-admin', isSystem: true, name: 'Admin', permissions: [{ permissionKey: 'roles.update' }] };
const NURSE_ROLE = { id: 'role-nurse', isSystem: false, name: 'Nurse', permissions: [] };

function userRecord(overrides: Record<string, unknown> = {}) {
  return { id: 'u2', hospitalId: HOSPITAL_ID, fullName: 'Ravi Mehta', roles: [NURSE_ROLE], isActive: true, version: 1, ...overrides };
}

const allUserPermissions = ['users.update', 'users.deactivate', 'roles.update'];

beforeEach(() => {
  vi.mocked(repo.findRoles).mockImplementation(async (_h, ids) => [ADMIN_ROLE, NURSE_ROLE].filter((r) => ids.includes(r.id)) as never);
  vi.mocked(repo.updateUser).mockImplementation(async (id, data) => ({ ...userRecord({ id }), ...data }) as never);
});

describe('usersService.update', () => {
  it('needs users.deactivate to deactivate', async () => {
    vi.mocked(repo.findUser).mockResolvedValue(userRecord() as never);
    await expect(usersService.update(makeCtx(['users.update']), 'u2', { isActive: false, version: 1 })).rejects.toMatchObject({ status: 403 });
  });

  it('needs users.update to change details', async () => {
    vi.mocked(repo.findUser).mockResolvedValue(userRecord() as never);
    await expect(usersService.update(makeCtx(['users.deactivate']), 'u2', { fullName: 'New Name', version: 1 })).rejects.toMatchObject({ status: 403 });
  });

  it('stops users deactivating themselves', async () => {
    vi.mocked(repo.findUser).mockResolvedValue(userRecord({ id: ADMIN_ID }) as never);
    await expect(usersService.update(makeCtx(allUserPermissions), ADMIN_ID, { isActive: false, version: 1 })).rejects.toMatchObject({ code: 'CANNOT_CHANGE_SELF' });
  });

  it('keeps at least one active Admin', async () => {
    vi.mocked(repo.findUser).mockResolvedValue(userRecord({ roles: [ADMIN_ROLE] }) as never);
    vi.mocked(repo.countActiveUsersWithRole).mockResolvedValue(1);

    await expect(usersService.update(makeCtx(allUserPermissions), 'u2', { roleIds: [NURSE_ROLE.id], version: 1 })).rejects.toMatchObject({ code: 'LAST_ADMIN' });
  });

  it('locks the Admin role before counting, so two removals cannot both pass', async () => {
    vi.mocked(repo.findUser).mockResolvedValue(userRecord({ roles: [ADMIN_ROLE] }) as never);
    const order: string[] = [];
    vi.mocked(repo.lockRole).mockImplementation(async () => void order.push('lock'));
    vi.mocked(repo.countActiveUsersWithRole).mockImplementation(async () => (order.push('count'), 2));

    await usersService.update(makeCtx(allUserPermissions), 'u2', { isActive: false, version: 1 });
    expect(repo.lockRole).toHaveBeenCalledWith(ADMIN_ROLE.id, expect.anything());
    expect(order).toEqual(['lock', 'count']);
  });

  it('lets the last Admin gain another role, as long as Admin stays', async () => {
    vi.mocked(repo.findUser).mockResolvedValue(userRecord({ roles: [ADMIN_ROLE] }) as never);
    vi.mocked(repo.countActiveUsersWithRole).mockResolvedValue(1);

    await usersService.update(makeCtx(allUserPermissions), 'u2', { roleIds: [ADMIN_ROLE.id, NURSE_ROLE.id], version: 1 });

    expect(repo.setUserRoles).toHaveBeenCalledWith('u2', [ADMIN_ROLE.id, NURSE_ROLE.id], expect.any(String), expect.anything());
  });

  it('does not touch roles when the same set is sent in another order', async () => {
    vi.mocked(repo.findUser).mockResolvedValue(userRecord({ roles: [ADMIN_ROLE, NURSE_ROLE] }) as never);
    await usersService.update(makeCtx(allUserPermissions), 'u2', { roleIds: [NURSE_ROLE.id, ADMIN_ROLE.id], version: 1 });
    expect(repo.setUserRoles).not.toHaveBeenCalled();
  });

  it('stops users changing their own roles', async () => {
    vi.mocked(repo.findUser).mockResolvedValue(userRecord({ id: ADMIN_ID }) as never);
    await expect(usersService.update(makeCtx(allUserPermissions), ADMIN_ID, { roleIds: [ADMIN_ROLE.id], version: 1 })).rejects.toMatchObject({ code: 'CANNOT_CHANGE_SELF' });
  });

  it('logs a deactivated user out everywhere', async () => {
    vi.mocked(repo.findUser).mockResolvedValue(userRecord() as never);

    await usersService.update(makeCtx(allUserPermissions), 'u2', { isActive: false, version: 1 });

    expect(repo.revokeAllForUser).toHaveBeenCalledWith('u2', null, expect.anything());
  });

  it('rejects a role from another hospital', async () => {
    vi.mocked(repo.findUser).mockResolvedValue(userRecord() as never);
    await expect(usersService.update(makeCtx(allUserPermissions), 'u2', { roleIds: [NURSE_ROLE.id, 'role-elsewhere'], version: 1 })).rejects.toMatchObject({ code: 'INVALID_ROLE' });
  });
});

describe('optimistic locking', () => {
  it('refuses a save based on an old version', async () => {
    vi.mocked(repo.findUser).mockResolvedValue(userRecord({ version: 2 }) as never);
    await expect(usersService.update(makeCtx(allUserPermissions), 'u2', { fullName: 'Old Copy', version: 1 })).rejects.toMatchObject({ code: 'STALE_RECORD' });
  });
});

describe('privilege escalation', () => {
  const manager = makeCtx(['users.update', 'users.reset_password', 'users.unlock']);

  it('cannot give a role with permissions the actor lacks', async () => {
    vi.mocked(repo.findUser).mockResolvedValue(userRecord() as never);
    await expect(usersService.update(manager, 'u2', { roleIds: [NURSE_ROLE.id, ADMIN_ROLE.id], version: 1 })).rejects.toMatchObject({
      status: 403,
      code: 'PRIVILEGE_ESCALATION',
      details: { missing: ['roles.update'] },
    });
  });

  it('cannot create a user with a role above the actor', async () => {
    await expect(
      usersService.create(manager, { email: 'x@hospital.local', fullName: 'X', phone: null, roleIds: [ADMIN_ROLE.id], temporaryPassword: 'TempPass2026' }),
    ).rejects.toMatchObject({ code: 'PRIVILEGE_ESCALATION' });
  });

  it.each([
    ['update', () => usersService.update(manager, 'u2', { fullName: 'Taken Over', version: 1 })],
    ['resetPassword', () => usersService.resetPassword(manager, 'u2')],
    ['unlock', () => usersService.unlock(manager, 'u2')],
    ['endAllSessions', () => usersService.endAllSessions(manager, 'u2')],
  ])('cannot %s an account with more access', async (_name, call) => {
    vi.mocked(repo.findUser).mockResolvedValue(userRecord({ roles: [ADMIN_ROLE] }) as never);
    await expect(call()).rejects.toMatchObject({ status: 403, code: 'TARGET_MORE_PRIVILEGED' });
  });
});

describe('usersService.resetPassword', () => {
  it('generates a temporary password that meets the policy and returns it once', async () => {
    vi.mocked(repo.findUser).mockResolvedValue(userRecord() as never);
    const result = await usersService.resetPassword(makeCtx(['users.reset_password']), 'u2');
    expect(passwordPolicy.safeParse(result.temporaryPassword).success).toBe(true);
    expect(vi.mocked(repo.updateUser).mock.calls[0]![1]).toMatchObject({ mustChangePassword: true, lockedUntil: null });
    expect(repo.revokeAllForUser).toHaveBeenCalledWith('u2', null, expect.anything());
  });

  it('does not echo a password the admin chose', async () => {
    vi.mocked(repo.findUser).mockResolvedValue(userRecord() as never);
    expect(await usersService.resetPassword(makeCtx(['users.reset_password']), 'u2', 'Chosen12345')).toEqual({});
  });
});

describe('usersService.unlock', () => {
  it('clears the lockout and keeps the password', async () => {
    vi.mocked(repo.findUser).mockResolvedValue(userRecord({ lockedUntil: new Date(Date.now() + 60_000) }) as never);
    await usersService.unlock(makeCtx(['users.update']), 'u2');
    const data = vi.mocked(repo.updateUser).mock.calls[0]![1];
    expect(data).toMatchObject({ failedLoginCount: 0, lockedUntil: null });
    expect(data).not.toHaveProperty('passwordHash');
  });
});

describe('usersService.endSession', () => {
  it("says so when the session is not this user's", async () => {
    vi.mocked(repo.findUser).mockResolvedValue(userRecord() as never);
    vi.mocked(repo.revokeSession).mockResolvedValue(false);
    await expect(usersService.endSession(makeCtx(['users.sessions.manage']), 'u2', 'other')).rejects.toMatchObject({ status: 404 });
  });
});

describe('usersService.create', () => {
  it('creates the account with a temporary password that must be changed', async () => {
    vi.mocked(repo.createUser).mockImplementation(async (data) => ({ id: 'new', ...data, roles: [NURSE_ROLE] }) as never);

    await usersService.create(makeCtx(['users.create']), {
      email: 'new@hospital.local',
      fullName: 'New Nurse',
      phone: null,
      roleIds: [NURSE_ROLE.id],
      temporaryPassword: 'Temporary123',
    });

    expect(vi.mocked(repo.createUser).mock.calls[0]![0]).toMatchObject({ passwordHash: 'hash', mustChangePassword: true, hospitalId: HOSPITAL_ID });
  });

  it('generates and returns a temporary password when none is given', async () => {
    vi.mocked(repo.createUser).mockImplementation(async (data) => ({ id: 'new', ...data, roles: [NURSE_ROLE] }) as never);
    const user = await usersService.create(makeCtx(['users.create']), { email: 'x@hospital.local', fullName: 'X', phone: null, roleIds: [NURSE_ROLE.id] });
    expect(user.temporaryPassword).toMatch(/^[A-Za-z0-9]{4}-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}$/);
  });
});
