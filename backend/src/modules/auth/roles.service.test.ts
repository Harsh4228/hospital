import { describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() } }));
vi.mock('./auth.repository.ts', () => ({
  authRepository: { findRole: vi.fn(), replaceRolePermissions: vi.fn() },
}));

const { rolesService } = await import('./roles.service.ts');
const { authRepository: repo } = await import('./auth.repository.ts');
const { auditService } = await import('../../audit/index.ts');

const ctx = makeCtx(['roles.update', 'users.read']);

describe('rolesService.updatePermissions', () => {
  it('rejects permissions that are not in the catalog', async () => {
    await expect(rolesService.updatePermissions(ctx, 'r1', ['users.read', 'made.up'], 1)).rejects.toMatchObject({
      status: 400,
      details: { unknown: ['made.up'] },
    });
  });

  it('never edits a system role', async () => {
    vi.mocked(repo.findRole).mockResolvedValue({ id: 'r1', name: 'Admin', isSystem: true, permissions: [] } as never);
    await expect(rolesService.updatePermissions(ctx, 'r1', ['users.read'], 1)).rejects.toMatchObject({ code: 'SYSTEM_ROLE_LOCKED' });
  });

  it('never lets an editor change a role they hold', async () => {
    const own = ctx.user.roleIds[0]!;
    vi.mocked(repo.findRole).mockResolvedValue({ id: own, name: 'Hospital admin', isSystem: false, version: 1, permissions: [] } as never);
    await expect(rolesService.updatePermissions(ctx, own, [], 1)).rejects.toMatchObject({ code: 'OWN_ROLE_LOCKED' });
  });

  it('refuses to add a permission the editor does not have', async () => {
    vi.mocked(repo.findRole).mockResolvedValue({ id: 'r1', name: 'Nurse', isSystem: false, version: 1, permissions: [{ permissionKey: 'settings.read' }] } as never);
    await expect(rolesService.updatePermissions(ctx, 'r1', ['settings.read', 'audit.read'], 1)).rejects.toMatchObject({
      status: 403,
      code: 'PRIVILEGE_ESCALATION',
      details: { missing: ['audit.read'] },
    });
  });

  it('lets the editor keep or remove permissions they do not have', async () => {
    vi.mocked(repo.findRole).mockResolvedValue({ id: 'r1', name: 'Nurse', isSystem: false, version: 1, permissions: [{ permissionKey: 'settings.read' }] } as never);
    const role = await rolesService.updatePermissions(ctx, 'r1', ['settings.read'], 1);
    expect(role.permissions).toEqual(['settings.read']);
  });

  it('replaces the permissions and audits the change', async () => {
    vi.mocked(repo.findRole).mockResolvedValue({
      id: 'r1',
      name: 'Nurse',
      isSystem: false,
      version: 1,
      permissions: [{ permissionKey: 'settings.read' }],
    } as never);

    const role = await rolesService.updatePermissions(ctx, 'r1', ['users.read', 'users.read'], 1);

    expect(role.permissions).toEqual(['users.read']);
    expect(repo.replaceRolePermissions).toHaveBeenCalledWith('r1', ['users.read'], ctx.user.id, expect.anything(), 1);
    expect(auditService.record).toHaveBeenCalledWith(
      ctx,
      expect.objectContaining({ action: 'permissions_change', changes: { permissions: { from: ['settings.read'], to: ['users.read'] } } }),
      expect.anything(),
    );
  });
});
