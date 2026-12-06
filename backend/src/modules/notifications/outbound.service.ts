import { auditService } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import { messaging } from './messaging.ts';
import { outboundRepository as repo } from './outbound.repository.ts';

export type OutboundChannel = 'SMS' | 'WHATSAPP' | 'EMAIL';

export interface QueueMessageInput {
  channel: OutboundChannel;
  recipient: string;
  template: string;
  body: string;
  patientId?: string | null;
  entityType?: string | null;
  entityId?: string | null;
}

// Masks a phone or email for lists: 98•••••210, a•••@gmail.com.
export function maskRecipient(recipient: string) {
  if (recipient.includes('@')) {
    const [name, domain] = recipient.split('@');
    return `${name!.slice(0, 1)}•••@${domain}`;
  }
  return recipient.length > 5 ? `${recipient.slice(0, 2)}${'•'.repeat(recipient.length - 5)}${recipient.slice(-3)}` : '•••';
}

function toMessage(row: Awaited<ReturnType<typeof repo.create>>) {
  return {
    id: row.id,
    channel: row.channel,
    recipient: maskRecipient(row.recipient),
    template: row.template,
    body: row.body,
    status: row.status,
    error: row.error,
    patientId: row.patientId,
    entityType: row.entityType,
    entityId: row.entityId,
    sentAt: row.sentAt,
    createdAt: row.createdAt,
  };
}

async function attempt(id: string, message: { channel: OutboundChannel; recipient: string; body: string }) {
  if (!messaging.enabled) return;
  try {
    const { providerRef } = await messaging.send(message);
    await repo.update(id, { status: 'SENT', sentAt: new Date(), providerRef, error: null });
  } catch (error) {
    await repo.update(id, { status: 'FAILED', error: error instanceof Error ? error.message.slice(0, 300) : 'Send failed' });
  }
}

export const outboundService = {
  // Other modules queue messages inside their own transaction; sending happens after commit,
  // so a failed send never undoes a booking. With messaging off the message is stored as not sent.
  async queue(ctx: AuthedContext, input: QueueMessageInput, tx: Db) {
    if (!input.recipient.trim()) return null;
    const row = await repo.create(
      {
        hospitalId: ctx.user.hospitalId,
        branchId: ctx.user.branchId,
        channel: input.channel,
        recipient: input.recipient,
        template: input.template,
        body: input.body,
        status: messaging.enabled ? 'QUEUED' : 'NOT_SENT_DISABLED',
        patientId: input.patientId ?? null,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
        createdBy: ctx.user.id,
        updatedBy: ctx.user.id,
      },
      tx,
    );
    // Not awaited inside the transaction: runs once the caller has committed.
    if (messaging.enabled) setImmediate(() => void attempt(row.id, input));
    return row.id;
  },

  async list(ctx: AuthedContext, query: { page: number; pageSize: number; status?: 'QUEUED' | 'SENT' | 'FAILED' | 'NOT_SENT_DISABLED'; patientId?: string }) {
    const { rows, total } = await repo.list(ctx.user.branchId, query);
    await auditService.record(ctx, {
      action: 'read',
      entity: 'outbound_message',
      patientId: query.patientId ?? null,
      summary: query.patientId ? 'Viewed messages sent to a patient' : 'Viewed the message outbox',
    });
    return { ...toPage(rows.map(toMessage), total, query), messagingEnabled: messaging.enabled };
  },

  async resend(ctx: AuthedContext, id: string) {
    const row = await repo.find(ctx.user.branchId, id);
    if (!row) throw notFound('Message');
    if (!messaging.enabled) throw businessRule('MESSAGING_OFF', 'Messaging is not connected yet. Ask IT to set up the SMS or WhatsApp provider.');
    if (row.status === 'SENT') throw businessRule('ALREADY_SENT', 'This message was already sent.');
    await prisma.$transaction(async (tx) => {
      await repo.update(id, { status: 'QUEUED', error: null, updatedBy: ctx.user.id }, tx);
      await auditService.record(ctx, { action: 'update', entity: 'outbound_message', entityId: id, patientId: row.patientId, summary: `Resent a ${row.channel} message` }, tx);
    });
    await attempt(id, row);
    return toMessage((await repo.find(ctx.user.branchId, id))!);
  },
};
