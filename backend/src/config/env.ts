import 'dotenv/config';
import { z } from 'zod';

const emptyToUndefined = (v: unknown) =>
  typeof v === 'string' && v.trim() === '' ? undefined : v;

const optionalNonEmptyString = () =>
  z.preprocess(emptyToUndefined, z.string().min(1).optional());

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.string().default('info'),

CORS_ORIGINS: z.string().default('http://localhost:3000,https://sync-main.vercel.app'),
  APP_URL: z.string().url().default('http://localhost:4000'),
  FRONTEND_URL: z.string().url().default('http://localhost:3000'),

  MONGO_URI: z.string().min(1, 'MONGO_URI required'),

  JWT_ACCESS_SECRET: z.string().min(16),
  JWT_REFRESH_SECRET: z.string().min(16),
  JWT_RESET_SECRET: z.string().min(16),
  JWT_INVITE_SECRET: z.string().min(16),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL: z.string().default('30d'),
  RESET_TOKEN_TTL: z.string().default('30m'),
  INVITE_TOKEN_TTL: z.string().default('7d'),

  COOKIE_DOMAIN: optionalNonEmptyString(),
  COOKIE_SECURE: z
  .string()
  .transform((v) => v === 'true')
  .default('true'),
  /**
   * Path the refresh cookie is scoped to.
   *
   * Defaults to `/api/auth` — fine when the API is at the site root.
   * On the Vercel single-deploy with backend mounted at `/_/backend`, the BROWSER
   * sees the auth URL as `/_/backend/api/auth/refresh`, so the cookie must be
   * scoped there or the browser won't send it back. Set to `/_/backend/api/auth`.
   */
  COOKIE_PATH: z.string().default('/api/auth'),
  /**
   * Override SameSite — `lax` (same-origin, default for Vercel single-deploy)
   * or `none` (cross-origin like Vercel + Render).
   * If unset, we pick based on COOKIE_SECURE: `none` in secure mode, `lax` otherwise.
   */
  COOKIE_SAMESITE: z.preprocess(
    emptyToUndefined,
    z.enum(['lax', 'strict', 'none']).optional(),
  ),

  // === Storage ===
  // `cloudinary` (default) or `s3` (Cloudflare R2 in prod / Silo or MinIO in local Docker dev).
  STORAGE_PROVIDER: z.enum(['cloudinary', 's3']).default('cloudinary'),

  CLOUDINARY_CLOUD_NAME: optionalNonEmptyString(),
  CLOUDINARY_API_KEY: optionalNonEmptyString(),
  CLOUDINARY_API_SECRET: optionalNonEmptyString(),
  CLOUDINARY_UPLOAD_FOLDER: z.string().default('sync'),

  S3_ENDPOINT: z.preprocess(emptyToUndefined, z.string().url().optional()), // R2 or local Silo/MinIO
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().default('sync'),
  S3_ACCESS_KEY: optionalNonEmptyString(),                // Silo/MinIO root: minioadmin
  S3_SECRET_KEY: optionalNonEmptyString(),                // Silo/MinIO root: minioadmin
  S3_FORCE_PATH_STYLE: z.string().transform((v) => v !== 'false').default('true'),
  S3_PUBLIC_URL_BASE: z.preprocess(emptyToUndefined, z.string().url().optional()),

  // === Email ===
  // `resend` (prod), `smtp` (Mailpit/local dev), or `console` (dev log fallback).
  EMAIL_PROVIDER: z.enum(['resend', 'smtp', 'console']).default('console'),

  RESEND_API_KEY: optionalNonEmptyString(),
  RESEND_FROM: z.string().default('Taskora <noreply@example.com>'),

  SMTP_HOST: optionalNonEmptyString(),
  SMTP_PORT: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().optional()),
  SMTP_USER: optionalNonEmptyString(),
  SMTP_PASS: optionalNonEmptyString(),
  SMTP_SECURE: z.string().transform((v) => v === 'true').default('false'),
  SMTP_FROM: z.string().default('Taskora <noreply@example.com>'),

  RATE_LIMIT_AUTH_MAX: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_AUTH_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  RATE_LIMIT_INVITE_MAX: z.coerce.number().int().positive().default(20),
  RATE_LIMIT_INVITE_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  RATE_LIMIT_UPLOAD_MAX: z.coerce.number().int().positive().default(30),
  RATE_LIMIT_UPLOAD_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  RATE_LIMIT_GLOBAL_MAX: z.coerce.number().int().positive().default(300),
  RATE_LIMIT_GLOBAL_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),

  MAX_FILE_SIZE_MB: z.coerce.number().int().positive().default(5),

  // === LiveKit Cloud (optional — per-task group video calls) ===
  LIVEKIT_URL: z.preprocess(
    emptyToUndefined,
    z.string().url().optional(),
  ),
  LIVEKIT_API_KEY: optionalNonEmptyString(),
  LIVEKIT_API_SECRET: optionalNonEmptyString(),

  // === Cache (Upstash Redis — optional; falls back to in-memory cache) ===
  REDIS_URL: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .refine(
        (v) => v.startsWith('redis://') || v.startsWith('rediss://'),
        'REDIS_URL must start with redis:// or rediss://',
      )
      .optional(),
  ),
});

const parsed = EnvSchema.safeParse(process.env);

if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error('Invalid environment configuration:', parsed.error.format());
  throw new Error('Environment validation failed');
}

export const env = {
  ...parsed.data,
  CORS_ORIGINS_LIST: parsed.data.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
  isProd: parsed.data.NODE_ENV === 'production',
  isTest: parsed.data.NODE_ENV === 'test',
};

export type Env = typeof env;
