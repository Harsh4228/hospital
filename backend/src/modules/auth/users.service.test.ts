import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_ID, HOSPITAL_ID, makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() }, diffChanges: vi.fn(() => ({ isActive: { from: true, to: false } })) }));
vi.mock('./auth.repository.ts', () => ({
  authRepository: {
    findUser: vi.fn(),
    findRole: vi.fn(),
    createUser: vi.fn(),
    updateUser: vi.fn(),
    countActiveUsersWithRole: vi.fn(),
    revokeAllForUser: vi.fn(),
  },
}));
vi.mock('./passwords.ts', () => ({ hashPassword: vi.fn(async () => 'hash') }));

const { usersService } = await import('./users.service.ts');
const { authRepository: repo } = await import('./auth.repository.ts');

const ADMIN_ROLE = { id: 'role-admin', isSystem: true, name: 'Admin', permissions: [] };
const NURSE_ROLE = { id: 'role-nurse', isSystem: false, name: 'Nurse', permissions: [] };

function userRecord(overrides: Record<string, unknown> = {}) {
  return { id: 'u2', hospitalId: HOSPITAL_ID, fullName: 'Ravi Mehta', roleId: NURSE_ROLE.id, isActive: true, ...overrides };
}

const allUserPermissions = ['users.update', 'users.deactivate'];

beforeEach(() => {
  vi.mocked(repo.findRole).mockImplementation(async (_h, id) => ([ADMIN_ROLE, NURSE_ROLE].find((r) => r.id === id) ?? null) as never);
  vi.mocked(repo.updateUser).mockImplementation(async (id, data) => ({ ...userRecord({ id }), ...data }) as never);
});

describe('usersService.update', () => {
  it('needs users.deactivate to deactivate', async () => {
    vi.mocked(repo.findUser).mockResolvedValue(userRecord() as never);
    await expect(usersService.update(makeCtx(['users.update']), 'u2', { isActive: false })).rejects.toMatchObject({ status: 403 });
  });

  it('needs users.update to change details', async () => {
    vi.mocked(repo.findUser).mockResolvedValue(userRecord() as never);
    await expect(usersService.update(makeCtx(['users.deactivate']), 'u2', { fullName: 'New Name' })).rejects.toMatchObject({ status: 403 });
  });

  it('stops users deactivating themselves', async () => {
    vi.mocked(repo.findUser).mockResolvedValue(userRecord({ id: ADMIN_ID }) as never);
    await expect(usersService.update(makeCtx(allUserPermissions), ADMIN_ID, { isActive: false })).rejects.toMatchObject({ code: 'CANNOT_CHANGE_SELF' });
  });

  it('keeps at least one active Admin', async () => {
    vi.mocked(repo.findUser).mockResolvedValue(userRecord({ roleId: ADMIN_ROLE.id }) as never);
    vi.mocked(repo.countActiveUsersWithRole).mockResolvedValue(1);

    await expect(usersService.update(makeCtx(allUserPermissions), 'u2', { roleId: NURSE_ROLE.id })).rejects.toMatchObject({ code: 'LAST_ADMIN' });
  });

  it('logs a deactivated user out everywhere', async () => {
    vi.mocked(repo.findUser).mockResolvedValue(userRecord() as never);

    await usersService.update(makeCtx(allUserPermissions), 'u2', { isActive: false });

    expect(repo.revokeAllForUser).toHaveBeenCalledWith('u2', null, expect.anything());
  });

  it('rejects a role from another hospital', async () => {
    vi.mocked(repo.findUser).mockResolvedValue(userRecord() as never);
    await expect(usersService.update(makeCtx(allUserPermissions), 'u2', { roleId: 'role-elsewhere' })).rejects.toMatchObject({ code: 'INVALID_ROLE' });
  });
});

describe('usersService.create', () => {
  it('creates the account with a temporary password that must be changed', async () => {
    vi.mocked(repo.createUser).mockImplementation(async (data) => ({ id: 'new', ...data }) as never);

    await usersService.create(makeCtx(['users.create']), {
      email: 'new@hospita.local',
      fullName: 'New Nurse',
      phone: null,
      roleId: NURSE_ROLE.id,
      temporaryPassword: 'Temporary123',
    });

    expect(vi.mocked(repo.createUser).mock.calls[0]![0]).toMatchObject({ passwordHash: 'hash', mustChangePassword: true, hospitalId: HOSPITAL_ID });
  });
});
