import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// An in-memory stand-in for common_idempotency_key.
const rows = new Map<string, Record<string, unknown>>();
vi.mock('../database/client.ts', async () => {
  const { Prisma } = await vi.importActual<typeof import('../database/client.ts')>('../database/client.ts');
  const id = (w: { userId: string; key: string }) => `${w.userId}:${w.key}`;
  return {
    Prisma,
    prisma: {
      idempotencyKey: {
        create: async ({ data }: { data: { userId: string; key: string } }) => {
          if (rows.has(id(data))) throw new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'test' });
          rows.set(id(data), { ...data, responseStatus: null, responseBody: null, createdAt: new Date() });
        },
        findUnique: async ({ where }: { where: { userId_key: { userId: string; key: string } } }) => rows.get(id(where.userId_key)) ?? null,
        update: async ({ where, data }: { where: { userId_key: { userId: string; key: string } }; data: Record<string, unknown> }) => {
          rows.set(id(where.userId_key), { ...rows.get(id(where.userId_key)), ...data });
        },
        deleteMany: async ({ where }: { where: { userId?: string; key?: string } }) => {
          if (where.userId && where.key) rows.delete(id({ userId: where.userId, key: where.key }));
        },
      },
    },
  };
});

const { idempotency } = await import('./idempotency.ts');
const { errorHandler } = await import('./error-handler.ts');

let created = 0;
function app() {
  const a = express();
  a.use(express.json());
  a.use((req, _res, next) => {
    req.ctx = { requestId: 'r', ip: null, userAgent: null, sessionId: null, user: { id: 'u1' } as never };
    next();
  });
  a.post('/things', idempotency, (req, res) => {
    if (!req.body.name) return void res.status(400).json({ code: 'VALIDATION_ERROR', message: 'name', details: null });
    created += 1;
    res.status(201).json({ data: { id: `t${created}`, name: req.body.name } });
  });
  a.post('/dropped', idempotency, (req, res) => {
    // The client has gone by the time the handler answers, so 'finish' never fires.
    req.socket.destroy();
    created += 1;
    res.status(201).json({ data: { id: `t${created}` } });
  });
  a.use(errorHandler);
  return a;
}

// The response is stored after it is sent; give that a moment.
const settle = () => new Promise((r) => setTimeout(r, 20));

beforeEach(() => {
  rows.clear();
  created = 0;
});

describe('idempotency', () => {
  it('replays the first response for a repeated key, without creating twice', async () => {
    const a = app();
    const first = await request(a).post('/things').set('Idempotency-Key', 'key-0001').send({ name: 'Ward A' });
    await settle();
    const again = await request(a).post('/things').set('Idempotency-Key', 'key-0001').send({ name: 'Ward A' });

    expect(first.status).toBe(201);
    expect(again.status).toBe(201);
    expect(again.body).toEqual(first.body);
    expect(again.headers['idempotent-replayed']).toBe('true');
    expect(created).toBe(1);
  });

  it('refuses the same key for a different request', async () => {
    const a = app();
    await request(a).post('/things').set('Idempotency-Key', 'key-0002').send({ name: 'Ward A' });
    await settle();
    const other = await request(a).post('/things').set('Idempotency-Key', 'key-0002').send({ name: 'Ward B' });
    expect(other.status).toBe(422);
    expect(other.body.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('lets the same key be used again after an error, for the corrected request', async () => {
    const a = app();
    const bad = await request(a).post('/things').set('Idempotency-Key', 'key-0003').send({});
    await settle();
    const fixed = await request(a).post('/things').set('Idempotency-Key', 'key-0003').send({ name: 'Ward C' });
    expect(bad.status).toBe(400);
    expect(fixed.status).toBe(201);
  });

  it('stores the response even when the client drops the connection', async () => {
    await request(app()).post('/dropped').set('Idempotency-Key', 'key-0004').send({ name: 'X' }).catch(() => null);
    await settle();
    expect(rows.get('u1:key-0004')).toMatchObject({ responseStatus: 201, responseBody: { data: { id: 't1' } } });
  });

  it('lets a retry take over a claim abandoned without a response', async () => {
    const a = app();
    rows.set('u1:key-0005', { userId: 'u1', key: 'key-0005', requestHash: 'x', responseStatus: null, responseBody: null, createdAt: new Date(Date.now() - 120_000), expiresAt: new Date(Date.now() + 3_600_000) });
    const first = await request(a).post('/things').set('Idempotency-Key', 'key-0005').send({ name: 'Ward E' });
    const retry = await request(a).post('/things').set('Idempotency-Key', 'key-0005').send({ name: 'Ward E' });
    expect(first.status).toBe(409);
    expect(retry.status).toBe(201);
  });

  it('does nothing without the header', async () => {
    const a = app();
    await request(a).post('/things').send({ name: 'X' });
    await request(a).post('/things').send({ name: 'X' });
    expect(created).toBe(2);
  });

  it('rejects a malformed key', async () => {
    const res = await request(app()).post('/things').set('Idempotency-Key', 'no').send({ name: 'X' });
    expect(res.body.code).toBe('BAD_IDEMPOTENCY_KEY');
  });
});
