import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() } }));
// Messaging off, as on a fresh install (decision 0021). `enabled` is switched per test.
const driver = { enabled: false, send: vi.fn(async () => ({ providerRef: 'ref-1' })) };
vi.mock('./messaging.ts', () => ({ messaging: driver }));

function message(overrides: Record<string, unknown> = {}) {
  return {
    id: 'msg-1',
    hospitalId: 'h',
    branchId: 'b',
    channel: 'SMS',
    recipient: '+919876543210',
    template: 'APPOINTMENT_BOOKED',
    body: 'Your appointment is booked.',
    status: 'NOT_SENT_DISABLED',
    error: null,
    providerRef: null,
    patientId: 'patient-1',
    entityType: 'appointment',
    entityId: 'appt-1',
    sentAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    createdBy: null,
    updatedBy: null,
    ...overrides,
  };
}

vi.mock('./outbound.repository.ts', () => ({
  outboundRepository: {
    create: vi.fn(async (data: Record<string, unknown>) => message(data)),
    update: vi.fn(async () => message()),
    find: vi.fn(async () => message()),
    list: vi.fn(async () => ({ rows: [message()], total: 1 })),
  },
}));

const { outboundService, maskRecipient } = await import('./outbound.service.ts');
const { outboundRepository: repo } = await import('./outbound.repository.ts');
const { auditService } = await import('../../audit/index.ts');

const ctx = makeCtx(['notifications.outbound.read']);
const input = { channel: 'SMS' as const, recipient: '+919876543210', template: 'APPOINTMENT_BOOKED', body: 'Booked', patientId: 'patient-1' };

beforeEach(() => {
  vi.clearAllMocks();
  driver.enabled = false;
});

describe('maskRecipient', () => {
  it('hides the middle of a phone number and the name of an email', () => {
    expect(maskRecipient('+919876543210')).toBe('+9••••••••210');
    expect(maskRecipient('asha@gmail.com')).toBe('a•••@gmail.com');
    expect(maskRecipient('123')).toBe('•••');
  });
});

describe('queue', () => {
  it('stores the message as not sent while messaging is off, and sends nothing', async () => {
    await outboundService.queue(ctx, input, {} as never);
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ status: 'NOT_SENT_DISABLED', patientId: 'patient-1' }), expect.anything());
    expect(driver.send).not.toHaveBeenCalled();
  });

  it('queues it when a provider is set', async () => {
    driver.enabled = true;
    await outboundService.queue(ctx, input, {} as never);
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ status: 'QUEUED' }), expect.anything());
  });

  it('skips a message with no recipient', async () => {
    expect(await outboundService.queue(ctx, { ...input, recipient: ' ' }, {} as never)).toBeNull();
    expect(repo.create).not.toHaveBeenCalled();
  });
});

describe('list', () => {
  it('masks recipients, says whether messaging is on, and audits the read', async () => {
    const page = await outboundService.list(ctx, { page: 1, pageSize: 25 });
    expect(page.data[0]!.recipient).not.toContain('98765');
    expect(page.messagingEnabled).toBe(false);
    expect(auditService.record).toHaveBeenCalledWith(ctx, expect.objectContaining({ action: 'read', entity: 'outbound_message' }));
  });
});

describe('resend', () => {
  it('refuses while messaging is off, and for a message already sent', async () => {
    await expect(outboundService.resend(ctx, 'msg-1')).rejects.toMatchObject({ code: 'MESSAGING_OFF' });
    driver.enabled = true;
    vi.mocked(repo.find).mockResolvedValueOnce(message({ status: 'SENT' }) as never);
    await expect(outboundService.resend(ctx, 'msg-1')).rejects.toMatchObject({ code: 'ALREADY_SENT' });
  });

  it('sends again and records it as sent', async () => {
    driver.enabled = true;
    vi.mocked(repo.find).mockResolvedValueOnce(message({ status: 'FAILED' }) as never);
    await outboundService.resend(ctx, 'msg-1');
    expect(driver.send).toHaveBeenCalled();
    expect(repo.update).toHaveBeenCalledWith('msg-1', expect.objectContaining({ status: 'SENT', providerRef: 'ref-1' }));
  });
});
