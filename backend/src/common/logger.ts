import { pino } from 'pino';
import { env } from '../config/env.ts';

// Logs never contain patient data. Request lines keep only what is needed to trace a problem:
// method, path without its query string (searches carry names and phone numbers), status,
// timing, request id and the caller's IP. No headers, bodies or query parameters.
export const logger = pino({
  level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL,
  redact: {
    // Defence in depth, in case something logs an object directly.
    paths: [
      'req.headers', 'req.query', 'req.body', 'res.headers',
      '*.password', '*.passwordHash', '*.temporaryPassword', '*.newPassword', '*.currentPassword',
      '*.idProof', '*.idProofNumber', '*.phone', '*.email', '*.fullName', '*.firstName', '*.lastName',
    ],
    remove: true,
  },
  ...(env.NODE_ENV === 'development' ? { transport: { target: 'pino-pretty' } } : {}),
});

interface SerializedRequest {
  id?: unknown;
  method?: string;
  url?: string;
  remoteAddress?: string;
}

// Used by pino-http for every request log line.
export const requestLogSerializers = {
  req: (req: SerializedRequest) => ({
    id: req.id,
    method: req.method,
    path: (req.url ?? '').split('?')[0],
    ip: req.remoteAddress,
  }),
  res: (res: { statusCode?: number }) => ({ statusCode: res.statusCode }),
};
