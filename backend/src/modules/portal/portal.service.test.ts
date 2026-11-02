import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() } }));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map()) } }));
vi.mock('../settings/index.ts', () => ({ settingsService: { getHospitalSummary: vi.fn(async () => ({ name: 'City Hospital', timezone: 'Asia/Kolkata', currency: 'INR' })) } }));
vi.mock('../patients/index.ts', () => ({
  patientsService: {
    brief: vi.fn(async (_ctx: unknown, id: string) => ({ id, mrn: 'MRN-2026-000001', fullName: 'Asha Rao', firstName: 'Asha', phone: '98765 43210', dateOfBirth: '1984-03-14' })),
  },
}));
vi.mock('../billing/index.ts', () => ({
  billingService: { portalView: vi.fn(async () => ({ account: { dueMinor: 0 }, bills: [], payments: [] })) },
}));
vi.mock('../appointments/index.ts', () => ({ appointmentsService: { portalView: vi.fn(async () => []) } }));
vi.mock('./portal.repository.ts', () => ({
  portalRepository: {
    listForPatient: vi.fn(async () => []),
    find: vi.fn(),
    findById: vi.fn(),
    findByTokenHash: vi.fn(),
    create: vi.fn(async (data: Record<string, unknown>) => link(data)),
    update: vi.fn(async (_id: string, data: Record<string, unknown>) => link(data)),
    recordFailure: vi.fn(async () => ({ lockedAt: null })),
    recordOpen: vi.fn(),
  },
}));

const { portalService, linkStatus, signPortalSession, verifyPortalSession } = await import('./portal.service.ts');
const { portalRepository: repo } = await import('./portal.repository.ts');
const { auditService } = await import('../../audit/index.ts');
const { billingService } = await import('../billing/index.ts');

const desk = makeCtx(['portal.links.manage']);
const visitor = { requestId: 'r', ip: '10.0.0.9', userAgent: 'phone', user: null, sessionId: null };

function link(overrides: Record<string, unknown> = {}) {
  return {
    id: 'link-1',
    hospitalId: 'hospital-1',
    branchId: 'branch-1',
    patientId: 'patient-1',
    tokenHash: 'hash',
    expiresAt: new Date(Date.now() + 86_400_000),
    failedAttempts: 0,
    lockedAt: null,
    revokedAt: null,
    revokedBy: null,
    lastOpenedAt: null,
    openCount: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
    createdBy: 'staff-1',
    updatedBy: 'staff-1',
    ...overrides,
  };
}

beforeEach(() => vi.clearAllMocks());

describe('linkStatus', () => {
  it('is active until it expires, is switched off or locks', () => {
    expect(linkStatus(link())).toBe('ACTIVE');
    expect(linkStatus(link({ expiresAt: new Date(Date.now() - 1) }))).toBe('EXPIRED');
    expect(linkStatus(link({ revokedAt: new Date() }))).toBe('REVOKED');
    expect(linkStatus(link({ lockedAt: new Date() }))).toBe('LOCKED');
  });
});

describe('sharing a link', () => {
  it('returns the token once and stores only its hash, audited for the patient', async () => {
    const result = await portalService.createLink(desk, 'patient-1');
    const stored = vi.mocked(repo.create).mock.calls[0]![0] as { tokenHash: string; expiresAt: Date };
    expect(result.token).toMatch(/^[\w-]{40,}$/);
    expect(stored.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.tokenHash).not.toContain(result.token);
    expect(stored.expiresAt.getTime() - Date.now()).toBeGreaterThan(6 * 86_400_000);
    expect(auditService.record).toHaveBeenCalledWith(desk, expect.objectContaining({ action: 'create', patientId: 'patient-1' }), expect.anything());
  });
});

describe('opening a link', () => {
  const details = { token: 'x'.repeat(43), dateOfBirth: '1984-03-14', phoneLast4: '3210' };

  it('opens with the right date of birth and phone digits, audited as the patient', async () => {
    vi.mocked(repo.findByTokenHash).mockResolvedValueOnce(link() as never);
    const result = await portalService.verify(visitor, details);
    expect(result.firstName).toBe('Asha');
    expect(verifyPortalSession(result.session)).toBe('link-1');
    expect(repo.recordOpen).toHaveBeenCalledWith('link-1');
    expect(auditService.record).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: 'login', actor: expect.objectContaining({ id: null }) }));
  });

  it('counts a wrong try, and locks the link at the limit', async () => {
    vi.mocked(repo.findByTokenHash).mockResolvedValueOnce(link() as never);
    await expect(portalService.verify(visitor, { ...details, phoneLast4: '0000' })).rejects.toMatchObject({ status: 401, code: 'DETAILS_DO_NOT_MATCH' });
    expect(repo.recordFailure).toHaveBeenCalledWith('link-1', 5);

    vi.mocked(repo.findByTokenHash).mockResolvedValueOnce(link() as never);
    vi.mocked(repo.recordFailure).mockResolvedValueOnce({ lockedAt: new Date() });
    await expect(portalService.verify(visitor, { ...details, dateOfBirth: '1990-01-01' })).rejects.toMatchObject({ status: 423, code: 'LINK_LOCKED' });
  });

  it('refuses unknown, expired, switched-off and locked links', async () => {
    vi.mocked(repo.findByTokenHash).mockResolvedValueOnce(null);
    await expect(portalService.verify(visitor, details)).rejects.toMatchObject({ status: 410 });
    vi.mocked(repo.findByTokenHash).mockResolvedValueOnce(link({ revokedAt: new Date() }) as never);
    await expect(portalService.verify(visitor, details)).rejects.toMatchObject({ status: 410 });
    vi.mocked(repo.findByTokenHash).mockResolvedValueOnce(link({ lockedAt: new Date() }) as never);
    await expect(portalService.verify(visitor, details)).rejects.toMatchObject({ status: 423 });
    expect(repo.recordOpen).not.toHaveBeenCalled();
  });
});

describe("the patient's view", () => {
  it('shows their bills and appointments from the link, read in its branch', async () => {
    vi.mocked(repo.findById).mockResolvedValueOnce(link() as never);
    const view = await portalService.view(visitor, signPortalSession('link-1'));
    expect(view).toMatchObject({ hospital: { name: 'City Hospital' }, patient: { fullName: 'Asha Rao', mrn: 'MRN-2026-000001' } });
    const ctx = vi.mocked(billingService.portalView).mock.calls[0]![0];
    expect(ctx.user).toMatchObject({ hospitalId: 'hospital-1', branchId: 'branch-1' });
    expect(ctx.user.permissions.size).toBe(0);
    expect(auditService.record).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: 'read', patientId: 'patient-1' }));
  });

  it('ends at once when the link is switched off, and without a valid session', async () => {
    vi.mocked(repo.findById).mockResolvedValueOnce(link({ revokedAt: new Date() }) as never);
    await expect(portalService.view(visitor, signPortalSession('link-1'))).rejects.toMatchObject({ status: 401, code: 'PORTAL_SESSION_ENDED' });
    await expect(portalService.view(visitor, 'not-a-token')).rejects.toMatchObject({ status: 401 });
    await expect(portalService.view(visitor, undefined)).rejects.toMatchObject({ status: 401 });
  });
});
