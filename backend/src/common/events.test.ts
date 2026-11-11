import { describe, expect, it, vi } from 'vitest';
import { clearSubscriptions, publish, subscribe } from './events.ts';
import { makeCtx } from '../test/context.ts';
import type { Db } from '../database/client.ts';

describe('domain events', () => {
  it('runs subscribers in order inside the publisher transaction', async () => {
    clearSubscriptions();
    const calls: string[] = [];
    const mockDb = {} as Db;
    const ctx = makeCtx();

    subscribe('OpdVisitCompleted', async (_c, event, tx) => {
      expect(tx).toBe(mockDb);
      calls.push(`handler1:${event.visitId}`);
    });

    subscribe('OpdVisitCompleted', async (_c, event) => {
      calls.push(`handler2:${event.visitId}`);
    });

    await publish(
      ctx,
      {
        name: 'OpdVisitCompleted',
        visitId: 'v-123',
        patientId: 'p-1',
        doctorId: 'd-1',
        branchId: 'b-1',
        hospitalId: 'h-1',
        serviceIds: ['svc-1'],
      },
      mockDb,
    );

    expect(calls).toEqual(['handler1:v-123', 'handler2:v-123']);
  });

  it('does nothing when no handlers exist for an event', async () => {
    clearSubscriptions();
    const ctx = makeCtx();
    await expect(
      publish(
        ctx,
        {
          name: 'LabResultVerified',
          orderId: 'ord-1',
          patientId: 'p-1',
          orderingDoctorId: null,
          branchId: 'b-1',
          hospitalId: 'h-1',
        },
        {} as Db,
      ),
    ).resolves.toBeUndefined();
  });
});

