import { createHash, randomBytes, randomInt } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.ts';

// Stamped into every access token. It keeps the product's former name (Hospita) on purpose:
// changing it would log every user out.
const ISSUER = 'hospita-api';

// The access token names the user and the session (the refresh token family) it belongs to,
// so ending a session also stops its access tokens straight away.
export function signAccessToken(userId: string, sessionId: string) {
  return jwt.sign({ sid: sessionId }, env.JWT_ACCESS_SECRET, {
    subject: userId,
    issuer: ISSUER,
    algorithm: 'HS256',
    expiresIn: env.ACCESS_TOKEN_TTL_MINUTES * 60,
  });
}

// Null for a missing, expired or tampered token.
export function verifyAccessToken(token: string): { userId: string; sessionId: string | null } | null {
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { issuer: ISSUER, algorithms: ['HS256'] });
    if (typeof payload !== 'object' || typeof payload.sub !== 'string') return null;
    return { userId: payload.sub, sessionId: typeof payload.sid === 'string' ? payload.sid : null };
  } catch {
    return null;
  }
}

export function newRefreshToken() {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

// A temporary password an admin can read out or write down: three groups of 4, no look-alike
// characters (0/O, 1/l/I), always with letters and a digit. Example: "Kx7m-Pq4t-Rz9w".
const LETTERS = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';

export function generateTemporaryPassword() {
  const pick = (chars: string) => chars[randomInt(chars.length)]!;
  const group = () => `${pick(LETTERS)}${pick(LETTERS)}${pick(DIGITS)}${pick(LETTERS)}`;
  return `${group()}-${group()}-${group()}`;
}
