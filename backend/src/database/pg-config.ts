import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type pg from 'pg';

export interface BuildPgConfigOptions {
  /** Optional path to a PEM CA certificate file, or the inline PEM text itself. */
  sslCa?: string;
  /** PostgreSQL startup options passed to pg (e.g. '-c TimeZone=UTC'). */
  options?: string;
}

const LENIENT_SSL_MODES = new Set(['prefer', 'allow', 'require', 'no-verify']);

function loadCaCertificate(sslCa: string): string {
  const trimmed = sslCa.trim();
  if (trimmed.startsWith('-----BEGIN')) {
    return trimmed.replace(/\\n/g, '\n');
  }
  return readFileSync(resolve(trimmed), 'utf8');
}

/**
 * Builds a node-postgres (pg) connection config that handles cloud TLS parameters cleanly.
 *
 * pg v8 parses `sslmode=require` from a connection string as `verify-full` (rejecting
 * managed-DB project CAs such as Aiven's unless a CA cert is supplied or `sslmode` is
 * handled explicitly) and ignores `config.ssl` whenever `sslmode` remains in the URL.
 */
export function buildPgConfig(
  connectionString: string,
  { sslCa, options }: BuildPgConfigOptions = {},
): pg.PoolConfig {
  const base: pg.PoolConfig = { connectionString, ...(options ? { options } : {}) };

  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    return base;
  }

  const sslmode = url.searchParams.get('sslmode')?.toLowerCase();
  const sslaccept = url.searchParams.get('sslaccept')?.toLowerCase();
  const hasRootCert = url.searchParams.has('sslrootcert');

  const stripSslQueryParams = () => {
    url.searchParams.delete('sslmode');
    url.searchParams.delete('uselibpqcompat');
    url.searchParams.delete('sslaccept');
    return url.toString();
  };

  if (sslCa?.trim()) {
    return {
      ...base,
      connectionString: stripSslQueryParams(),
      ssl: { ca: loadCaCertificate(sslCa), rejectUnauthorized: true },
    };
  }

  if (sslmode === 'disable') {
    return base;
  }

  if (!hasRootCert && ((sslmode && LENIENT_SSL_MODES.has(sslmode)) || sslaccept === 'accept_invalid_certs')) {
    return {
      ...base,
      connectionString: stripSslQueryParams(),
      ssl: { rejectUnauthorized: false },
    };
  }

  return base;
}

/**
 * Normalizes a PostgreSQL URL for Prisma's schema-engine (`prisma migrate deploy`),
 * attaching `sslrootcert` when `DATABASE_SSL_CA` points to a file or
 * `sslaccept=accept_invalid_certs` when `sslmode=require` has no CA file configured.
 */
export function buildMigrationUrl(connectionString: string | undefined, sslCa?: string): string | undefined {
  if (!connectionString) return connectionString;

  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    return connectionString;
  }

  const trimmedCa = sslCa?.trim();
  if (trimmedCa && !trimmedCa.startsWith('-----BEGIN')) {
    url.searchParams.set('sslrootcert', resolve(trimmedCa));
    url.searchParams.delete('sslaccept');
    return url.toString();
  }

  const sslmode = url.searchParams.get('sslmode')?.toLowerCase();
  if (
    (sslmode === 'require' || sslmode === 'prefer') &&
    !url.searchParams.has('sslrootcert') &&
    !url.searchParams.has('sslcert') &&
    !url.searchParams.has('sslaccept')
  ) {
    url.searchParams.set('sslaccept', 'accept_invalid_certs');
    return url.toString();
  }

  return connectionString;
}

