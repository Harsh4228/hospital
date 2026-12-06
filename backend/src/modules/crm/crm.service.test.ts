import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn(), recordMany: vi.fn() }, diffChanges: vi.fn(() => null) }));
vi.mock('../settings/index.ts', () => ({
  settingsService: {
    getHospitalSummary: vi.fn(async () => ({ name: 'City Hospital', timezone: 'Asia/Kolkata' })),
    departmentNames: vi.fn(async () => new Map()),
    getDepartment: vi.fn(async () => ({ id: 'dept-1' })),
  },
}));
vi.mock('../auth/index.ts', () => ({
  usersService: { names: vi.fn(async () => new Map([['owner-1', 'Priya Desk']])), idsWithPermission: vi.fn(async () => ['owner-1']) },
}));
vi.mock('../patients/index.ts', () => ({
  patientsService: {
    brief: vi.fn(async (_ctx: unknown, id: string) => ({ id, mrn: 'MRN-1', fullName: 'Asha Rao' })),
    briefs: vi.fn(async () => new Map([['patient-1', { id: 'patient-1', mrn: 'MRN-1', fullName: 'Asha Rao' }]])),
  },
}));
vi.mock('../notifications/index.ts', () => ({ outboundService: { queue: vi.fn(async () => 'msg-1') }, messaging: { enabled: false } }));

const NOW = new Date('2026-12-06T06:00:00Z');
const base = { hospitalId: 'h', branchId: 'b', version: 1, createdAt: NOW, updatedAt: NOW, createdBy: null, updatedBy: null };

function lead(overrides: Record<string, unknown> = {}) {
  return {
    ...base,
    id: 'lead-1',
    fullName: 'Ravi Kumar',
    phone: '9876543210',
    source: 'PHONE',
    interest: null,
    departmentId: null,
    campaignId: null,
    referralSourceId: null,
    status: 'NEW',
    lostReason: null,
    ownerId: 'owner-1',
    nextFollowUpOn: null,
    patientId: null,
    convertedAt: null,
    closedAt: null,
    note: null,
    campaign: null,
    referralSource: null,
    _count: { tasks: 0 },
    ...overrides,
  };
}

function complaint(overrides: Record<string, unknown> = {}) {
  return {
    ...base,
    id: 'c-1',
    patientId: null,
    complainantName: 'Asha Rao',
    complainantPhone: null,
    category: 'BILLING',
    severity: 'HIGH',
    description: 'Charged twice',
    assignedTo: null,
    status: 'OPEN',
    resolution: null,
    dueBy: new Date(NOW.getTime() + 24 * 3_600_000),
    resolvedAt: null,
    resolvedBy: null,
    closedAt: null,
    ...overrides,
  };
}

function campaign(overrides: Record<string, unknown> = {}) {
  return { ...base, id: 'camp-1', name: 'Diabetes camp', channel: 'SMS', audience: null, startsOn: NOW, endsOn: null, isActive: true, messagesQueued: 0, lastSentAt: null, ...overrides };
}

vi.mock('./crm.repository.ts', () => ({
  crmRepository: {
    createLead: vi.fn(async (data: Record<string, unknown>) => lead(data)),
    findLead: vi.fn(async () => lead()),
    updateLead: vi.fn(async (_id: string, data: Record<string, unknown>) => lead(data)),
    findCampaign: vi.fn(async () => campaign()),
    findReferralSource: vi.fn(async () => null),
    campaignRecipients: vi.fn(async () => [{ id: 'lead-1', phone: '9876543210', patientId: null }, { id: 'lead-2', phone: '9876543211', patientId: null }]),
    updateCampaign: vi.fn(async (_id: string, data: Record<string, unknown>) => campaign({ ...data, messagesQueued: 2 })),
    leadCounts: vi.fn(async () => new Map([['camp-1', 2]])),
    createTask: vi.fn(async (data: Record<string, unknown>) => ({ ...base, id: 't-1', status: 'OPEN', outcome: null, completedAt: null, completedBy: null, note: null, lead: { id: 'lead-1', fullName: 'Ravi', phone: '9876543210', status: 'NEW' }, ...data })),
    findTask: vi.fn(),
    updateTask: vi.fn(),
    listTasks: vi.fn(async () => ({ rows: [], total: 0 })),
    createComplaint: vi.fn(async (data: Record<string, unknown>) => complaint(data)),
    findComplaint: vi.fn(async () => complaint()),
    updateComplaint: vi.fn(async (_id: string, data: Record<string, unknown>) => complaint(data)),
    referredLeads: vi.fn(async () => []),
  },
}));

const { crmService, monthsBetween, tatHours, complaintDueBy } = await import('./crm.service.ts');
const { crmRepository: repo } = await import('./crm.repository.ts');
const { outboundService } = await import('../notifications/index.ts');
const { registerCrmFeedbackSource } = await import('./feedback-source.ts');

const ctx = makeCtx(['crm.read', 'crm.manage', 'crm.complaints.manage']);

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

describe('leads', () => {
  it('logs an enquiry owned by the caller by default', async () => {
    await crmService.createLead(ctx, { fullName: 'Ravi', phone: '9876543210', source: 'PHONE', interest: null, departmentId: null, campaignId: null, referralSourceId: null, ownerId: null, nextFollowUpOn: null, note: null });
    expect(vi.mocked(repo.createLead).mock.calls[0]![0]).toMatchObject({ ownerId: ctx.user.id });
  });

  it('refuses an owner who does not work on enquiries', async () => {
    await expect(
      crmService.createLead(ctx, { fullName: 'Ravi', phone: '9876543210', source: 'PHONE', interest: null, departmentId: null, campaignId: null, referralSourceId: null, ownerId: '00000000-0000-7000-8000-0000000000ff', nextFollowUpOn: null, note: null }),
    ).rejects.toMatchObject({ code: 'INVALID_OWNER' });
  });

  it('needs a reason to mark an enquiry lost', async () => {
    await expect(crmService.changeLeadStatus(ctx, 'lead-1', { version: 1, status: 'LOST', lostReason: null, patientId: null })).rejects.toMatchObject({ code: 'LOST_REASON_REQUIRED' });
  });

  it('converts and links the patient', async () => {
    await crmService.changeLeadStatus(ctx, 'lead-1', { version: 1, status: 'CONVERTED', lostReason: null, patientId: 'patient-1' });
    expect(vi.mocked(repo.updateLead).mock.calls[0]![1]).toMatchObject({ status: 'CONVERTED', patientId: 'patient-1', convertedAt: NOW });
  });

  it('does not reopen a converted enquiry', async () => {
    vi.mocked(repo.findLead).mockResolvedValueOnce(lead({ status: 'CONVERTED' }) as never);
    await expect(crmService.changeLeadStatus(ctx, 'lead-1', { version: 1, status: 'CONTACTED', lostReason: null, patientId: null })).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
  });

  it('refuses a stale version', async () => {
    await expect(crmService.changeLeadStatus(ctx, 'lead-1', { version: 7, status: 'CONTACTED', lostReason: null, patientId: null })).rejects.toMatchObject({ code: 'STALE_RECORD' });
  });
});

describe('tasks', () => {
  it('sets the enquiry follow-up date when a task is added', async () => {
    await crmService.createTask(ctx, { leadId: 'lead-1', dueOn: '2026-12-08', note: null, ownerId: null });
    expect(vi.mocked(repo.createTask).mock.calls[0]![0]).toMatchObject({ ownerId: 'owner-1' });
    expect(vi.mocked(repo.updateLead).mock.calls[0]![1]).toMatchObject({ nextFollowUpOn: new Date('2026-12-08T00:00:00Z') });
  });

  it('lists overdue tasks as open and due before today', async () => {
    await crmService.listTasks(ctx, { page: 1, pageSize: 25, search: undefined, due: 'OVERDUE', mine: true });
    expect(vi.mocked(repo.listTasks).mock.calls[0]![0]).toMatchObject({ ownerId: ctx.user.id, status: 'OPEN', dueOn: { lt: new Date('2026-12-06T00:00:00Z') } });
  });
});

describe('campaigns', () => {
  it('queues one message per open enquiry through the outbox', async () => {
    const result = await crmService.sendCampaignMessage(ctx, 'camp-1', 'Free sugar check on Sunday');
    expect(outboundService.queue).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ queued: 2, messagingEnabled: false });
  });

  it('does not message a print campaign', async () => {
    vi.mocked(repo.findCampaign).mockResolvedValueOnce(campaign({ channel: 'PRINT' }) as never);
    await expect(crmService.sendCampaignMessage(ctx, 'camp-1', 'Hello there')).rejects.toMatchObject({ code: 'CHANNEL_NOT_MESSAGING' });
  });
});

describe('complaints', () => {
  it('sets the target from the severity', async () => {
    await crmService.createComplaint(ctx, { patientId: null, complainantName: 'Asha', complainantPhone: null, category: 'BILLING', severity: 'MEDIUM', description: 'Charged twice', assignedTo: null });
    expect(vi.mocked(repo.createComplaint).mock.calls[0]![0]).toMatchObject({ dueBy: complaintDueBy(NOW, 'MEDIUM') });
  });

  it('needs a resolution to resolve, and records the TAT', async () => {
    await expect(crmService.changeComplaintStatus(ctx, 'c-1', { version: 1, status: 'RESOLVED', resolution: null })).rejects.toMatchObject({ code: 'RESOLUTION_REQUIRED' });
    const c = await crmService.changeComplaintStatus(ctx, 'c-1', { version: 1, status: 'RESOLVED', resolution: 'Refunded' });
    expect(c.status).toBe('RESOLVED');
    expect(c.tatHours).toBe(0);
  });

  it('cannot close a complaint that is not resolved', async () => {
    await expect(crmService.changeComplaintStatus(ctx, 'c-1', { version: 1, status: 'CLOSED', resolution: null })).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
  });
});

describe('helpers and feedback', () => {
  it('counts months and TAT', () => {
    expect(monthsBetween('2026-11', '2027-02')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
    expect(tatHours(NOW, new Date(NOW.getTime() + 90 * 60_000))).toBe(1.5);
  });

  it('reports feedback as not available until the portal supplies it', async () => {
    expect(await crmService.listFeedback(ctx, { page: 1, pageSize: 25 })).toMatchObject({ available: false, data: [] });
    registerCrmFeedbackSource(async () => ({ data: [{ id: 'f1', patientId: 'patient-1', rating: 4, comment: 'Kind staff', submittedAt: NOW }], meta: { page: 1, pageSize: 25, total: 1 } }));
    const page = await crmService.listFeedback(ctx, { page: 1, pageSize: 25 });
    expect(page).toMatchObject({ available: true, data: [{ id: 'f1', patient: { mrn: 'MRN-1' }, rating: 4 }] });
  });
});
