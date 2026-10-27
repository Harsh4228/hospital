import type { ErrorRequestHandler, RequestHandler } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { Prisma } from '../database/client.ts';
import { describeConnectionProblem } from '../database/connection-problem.ts';
import { AppError } from './errors.ts';
import { logger } from './logger.ts';

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({ code: 'NOT_FOUND', message: `No route for ${req.method} ${req.path}.`, details: null });
};

// The one place errors become HTTP responses, always as { code, message, details }.
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.status).json({ code: err.code, message: err.message, details: err.details ?? null });
    return;
  }

  if (err instanceof z.ZodError) {
    res.status(400).json({
      code: 'VALIDATION_ERROR',
      message: 'Some fields are missing or invalid.',
      details: err.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    });
    return;
  }

  // Malformed JSON body from express.json().
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ code: 'BAD_REQUEST', message: 'Request body is not valid JSON.', details: null });
    return;
  }

  if (err instanceof multer.MulterError) {
    const tooLarge = err.code === 'LIMIT_FILE_SIZE';
    res.status(tooLarge ? 413 : 400).json({
      code: tooLarge ? 'FILE_TOO_LARGE' : 'BAD_UPLOAD',
      message: tooLarge ? 'The file is too large. Upload a smaller file or scan at a lower resolution.' : 'Upload one file in the "file" field.',
      details: null,
    });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    res.status(409).json({
      code: 'CONFLICT',
      message: 'A record with the same value already exists.',
      details: { fields: err.meta?.target ?? null },
    });
    return;
  }

  // An update whose where (id + version) no longer matches: someone saved first.
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
    res.status(409).json({
      code: 'STALE_RECORD',
      message: 'Someone else changed or removed this record while you were editing. Reload to see the latest.',
      details: null,
    });
    return;
  }

  // The database is down or not set up: one line saying how to fix it, not a stack trace.
  const connectionProblem = describeConnectionProblem(err);
  if (connectionProblem) {
    logger.error({ requestId: req.ctx?.requestId }, connectionProblem);
    res.status(503).json({
      code: 'DATABASE_UNAVAILABLE',
      message: 'Hospital cannot reach its database right now. Try again in a minute, and contact IT if it keeps happening.',
      details: { requestId: req.ctx?.requestId ?? null },
    });
    return;
  }

  logger.error({ err, requestId: req.ctx?.requestId }, 'Unhandled error');
  res.status(500).json({
    code: 'INTERNAL_ERROR',
    message: 'Something went wrong. Try again, and contact IT if it keeps happening.',
    details: { requestId: req.ctx?.requestId ?? null },
  });
};
