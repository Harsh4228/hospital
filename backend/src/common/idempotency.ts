import { createHash } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { prisma, Prisma } from '../database/client.ts';
import { AppError } from './errors.ts';
import { logger } from './logger.ts';

// Idempotency keys for create requests. A client that may retry (the web app after a timeout,
// a double click) sends `Idempotency-Key: <random>` with a POST. The first request runs; a
// repeat with the same key gets the first response replayed instead of creating a duplicate.
//
//   same key, same request, first one finished  -> the stored response, `Idempotent-Replayed: true`
//   same key, first one still running           -> 409 REQUEST_IN_PROGRESS
//   same key, different request                 -> 422 IDEMPOTENCY_KEY_REUSED
//
// Keys are per user and kept 24 hours. Only successes are stored: after an error (a validation
// problem the user then fixes, or a 5xx) the same key can be sent again with the corrected request.
// The table is owned here, like the audit log is owned by src/audit.

const TTL_MS = 24 * 3_600_000;
// A claim with no response after this long was abandoned (the process stopped mid-request), so a
// retry may take it over instead of waiting on it for ever.
const CLAIM_TIMEOUT_MS = 60_000;
const KEY = /^[\w-]{8,100}$/;

const requestHash = (req: Request) =>
  createHash('sha256')
    .update(`${req.method} ${req.baseUrl}${req.path}\n${JSON.stringify(req.body ?? null)}`)
    .digest('hex');

export async function idempotency(req: Request, res: Response, next: NextFunction) {
  const key = req.header('idempotency-key');
  const userId = req.ctx.user?.id;
  if (!key || !userId) return next();
  if (!KEY.test(key)) return next(new AppError(400, 'BAD_IDEMPOTENCY_KEY', 'Idempotency-Key must be 8 to 100 letters, digits, - or _.'));

  const hash = requestHash(req);
  const path = `${req.baseUrl}${req.path}`;
  try {
    await prisma.idempotencyKey.create({
      data: { userId, key, method: req.method, path, requestHash: hash, expiresAt: new Date(Date.now() + TTL_MS) },
    });
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) return next(error);
    const first = await prisma.idempotencyKey.findUnique({ where: { userId_key: { userId, key } } });
    if (!first || first.expiresAt <= new Date()) {
      // Expired between the insert and the read: treat as new by clearing it and asking for a retry.
      await prisma.idempotencyKey.deleteMany({ where: { userId, key, expiresAt: { lte: new Date() } } });
      return next(new AppError(409, 'REQUEST_IN_PROGRESS', 'Try again in a moment.'));
    }
    if (first.responseStatus === null && first.createdAt.getTime() < Date.now() - CLAIM_TIMEOUT_MS) {
      await prisma.idempotencyKey.deleteMany({ where: { userId, key, responseStatus: null, createdAt: first.createdAt } });
      return next(new AppError(409, 'REQUEST_IN_PROGRESS', 'The earlier attempt did not finish. Try again.'));
    }
    if (first.requestHash !== hash) {
      return next(new AppError(422, 'IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was already used for a different request.'));
    }
    if (first.responseStatus === null) {
      return next(new AppError(409, 'REQUEST_IN_PROGRESS', 'The same request is still being processed. Wait a moment and reload.'));
    }
    res.setHeader('Idempotent-Replayed', 'true');
    if (first.responseBody === null) return void res.status(first.responseStatus).end();
    return void res.status(first.responseStatus).json(first.responseBody);
  }

  // Store the response as the handler sends it, not on 'finish': a client that drops the
  // connection never sees 'finish', which would leave the key stuck "in progress".
  let body: unknown = null;
  let stored = false;
  const store = () => {
    if (stored) return;
    stored = true;
    const settle =
      res.statusCode >= 300
        ? prisma.idempotencyKey.deleteMany({ where: { userId, key } })
        : prisma.idempotencyKey.update({
            where: { userId_key: { userId, key } },
            data: { responseStatus: res.statusCode, responseBody: body === null ? Prisma.DbNull : (body as Prisma.InputJsonValue) },
          });
    // Expired keys go now and then, piggybacking on writes rather than needing a job.
    const purge = Math.random() < 0.05 ? prisma.idempotencyKey.deleteMany({ where: { expiresAt: { lt: new Date() } } }) : null;
    Promise.all([settle, purge]).catch((err) => logger.error({ err, requestId: req.ctx.requestId }, 'Could not store idempotent response'));
  };
  const json = res.json.bind(res);
  res.json = (payload: unknown) => {
    body = payload;
    return json(payload);
  };
  const end = res.end.bind(res) as (...args: unknown[]) => Response;
  res.end = ((...args: unknown[]) => {
    store();
    return end(...args);
  }) as Response['end'];
  next();
}
