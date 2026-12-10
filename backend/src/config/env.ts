import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

loadDotenv({ quiet: true });

const booleanString = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4100),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.string().url(),
  // Optional CA certificate (file path or inline PEM) for managed PostgreSQL TLS verification (e.g. Aiven ca.pem).
  DATABASE_SSL_CA: z
    .string()
    .optional()
    .or(z.literal('').transform(() => undefined)),
  // Automatically apply pending Prisma migrations when the API server boots (server.ts).
  AUTO_MIGRATE: booleanString.default(true),
  // Origin of the web app, for CORS. The web app normally calls the API through its own /api proxy.
  CORS_ORIGIN: z.string().default('http://localhost:3100'),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().positive().default(15),
  // Absolute session length; staff log in again after this, whatever their activity.
  REFRESH_TOKEN_TTL_HOURS: z.coerce.number().int().positive().default(12),
  COOKIE_SECURE: booleanString.default(false),
  // 0 turns the lockout off (local development only).
  LOGIN_MAX_FAILED_ATTEMPTS: z.coerce.number().int().nonnegative().default(5),
  LOGIN_LOCK_MINUTES: z.coerce.number().int().positive().default(15),
  // A temporary password (new account or reset) stops working after this many hours unused.
  TEMPORARY_PASSWORD_TTL_HOURS: z.coerce.number().int().positive().default(72),
  // 32 random bytes, base64. Encrypts sensitive fields (patient ID numbers) in the database.
  // Losing it makes those fields unreadable; changing it needs a re-encryption step.
  FIELD_ENCRYPTION_KEY: z
    .string()
    .refine((value) => Buffer.from(value, 'base64').length === 32, 'FIELD_ENCRYPTION_KEY must be 32 bytes, base64-encoded'),
  // Where uploaded files (patient documents) are kept. Only 'local' exists for now; S3/R2 later.
  STORAGE_DRIVER: z.enum(['local']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('uploads'),
  UPLOAD_MAX_MB: z.coerce.number().positive().max(50).default(10),
  // How long a link shared with a patient (their bills and appointments) stays valid.
  PORTAL_LINK_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  // The hospital (tenant) the public website shows. Optional while one hospital runs per
  // installation; set it once several share a database (decision 0014).
  PUBLIC_HOSPITAL_ID: z
    .uuid('PUBLIC_HOSPITAL_ID must be a hospital id (UUID)')
    .optional()
    .or(z.literal('').transform(() => undefined)),

  // ---- Outside services (decision 0021). Every one is off by default; the app works without
  // them (manual entry, messages saved as "not sent"), and turning one on needs its keys.
  // ABDM gateway (ABHA creation, linking, health records exchange).
  ABDM_ENABLED: booleanString.default(false),
  // SMS / WhatsApp / email. 'none' stores messages as not sent; 'console' logs that one was sent (no content).
  MESSAGING_PROVIDER: z.enum(['none', 'console']).default('none'),
  // Teleconsultation links: 'none' means staff paste a link; 'jitsi' makes a meet.jit.si room.
  VIDEO_PROVIDER: z.enum(['none', 'jitsi']).default('none'),
  // Lab analysers, bedside monitors, PACS, Tally and payment links: interfaces come later.
  LAB_ANALYSER_IMPORT: booleanString.default(false),
  PACS_VIEWER_URL: z
    .url()
    .optional()
    .or(z.literal('').transform(() => undefined)),
  // Online payment links. Off: links are kept as not sent (placeholder URL) and staff mark them paid.
  PAYMENT_GATEWAY_ENABLED: booleanString.default(false),
  // AI helpers (scribe, ICD suggestions, lab summaries, forecasts). Off unless a key is set.
  AI_FEATURES_ENABLED: booleanString.default(false),
  ANTHROPIC_API_KEY: z
    .string()
    .optional()
    .or(z.literal('').transform(() => undefined)),
  // The Claude model the AI helpers use.
  AI_MODEL: z.string().min(1).default('claude-opus-5-5'),
});

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `  ${issue.path.join('.')}: ${issue.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  return parsed.data;
}

export const env = loadEnv();
