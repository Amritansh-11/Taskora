import Redis, { type RedisOptions } from 'ioredis';
import { env } from '../config/env';
import { logger } from '../config/logger';

export interface RedisClientLike {
  readonly status: string;
  get(key: string): Promise<string | null>;
  set(key: string, value: string, expiryMode?: 'EX', time?: number): Promise<'OK' | null>;
  del(...keys: string[]): Promise<number>;
  incr(key: string): Promise<number>;
  decr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<number>;
  pexpire(key: string, milliseconds: number): Promise<number>;
  pttl(key: string): Promise<number>;
  scan(cursor: string | number, ...args: (string | number)[]): Promise<[string, string[]]>;
  eval(script: string | Buffer, numkeys: number | string, ...args: (string | Buffer | number)[]): Promise<unknown>;
  connect?(): Promise<void>;
  quit(): Promise<string>;
  disconnect(reconnect?: boolean): void;
  on(event: string, listener: (...args: any[]) => void): any;
}

export interface RedisStatus {
  configured: boolean;
  connected: boolean;
  status: string;
  target?: string;
}

const CONNECT_TIMEOUT_MS = 2000;
const COMMAND_TIMEOUT_MS = 500;
const MAX_RECONNECT_ATTEMPTS = 5;
const ERROR_LOG_INTERVAL_MS = 30_000;

let client: RedisClientLike | null = null;
let overrideClient: RedisClientLike | null = null;
let lastErrorLogAt = 0;
let suppressedErrorCount = 0;
let reconnectExhausted = false;

export function sanitizeRedisTarget(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return '[invalid-redis-url]';
  }
}

function getConfiguredRedisUrl(): string | undefined {
  const raw = process.env.REDIS_URL ?? env.REDIS_URL;
  const trimmed = raw?.trim();
  return trimmed ? trimmed : undefined;
}

export function logRedisErrorThrottled(context: string, err: unknown): void {
  const now = Date.now();
  if (now - lastErrorLogAt < ERROR_LOG_INTERVAL_MS) {
    suppressedErrorCount += 1;
    return;
  }

  const rawMessage = err instanceof Error ? err.message : String(err ?? 'Unknown Redis error');
  // Redact any embedded credentials in connection error strings.
  const safeMessage = rawMessage.replace(/(rediss?:\/\/)([^@\s]+@)/gi, '$1[redacted]@');
  const suppressed = suppressedErrorCount;
  suppressedErrorCount = 0;
  lastErrorLogAt = now;

  logger.warn(
    { context, error: safeMessage, suppressedSinceLastLog: suppressed },
    'Redis cache unavailable; falling back to MongoDB / memory cache',
  );
}

function createRedisInstance(url: string): Redis {
  const isTls = url.startsWith('rediss://');
  const options: RedisOptions = {
    lazyConnect: true,
    enableOfflineQueue: false,
    connectTimeout: CONNECT_TIMEOUT_MS,
    commandTimeout: COMMAND_TIMEOUT_MS,
    maxRetriesPerRequest: 1,
    ...(isTls ? { tls: {} } : {}),
    retryStrategy(times: number) {
      if (times > MAX_RECONNECT_ATTEMPTS) {
        reconnectExhausted = true;
        return null;
      }
      return Math.min(times * 500, 3000);
    },
  };

  const instance = new Redis(url, options);
  const target = sanitizeRedisTarget(url);

  instance.on('ready', () => {
    reconnectExhausted = false;
    suppressedErrorCount = 0;
    logger.info({ target }, 'Redis cache connected');
  });

  instance.on('error', (err) => {
    logRedisErrorThrottled('client_error', err);
  });

  instance.on('end', () => {
    logger.info({ target, reconnectExhausted }, 'Redis connection closed');
  });

  return instance;
}

/**
 * Returns the active Redis client, or null when Redis is disabled (missing REDIS_URL,
 * test mode without an explicit mock client, or exhausted reconnect budget).
 */
export function getRedisClient(): RedisClientLike | null {
  if (overrideClient) return overrideClient;
  if (env.isTest) return null;

  const url = getConfiguredRedisUrl();
  if (!url) return null;

  if (!client) {
    reconnectExhausted = false;
    client = createRedisInstance(url) as unknown as RedisClientLike;
  }

  return client;
}

export function isRedisAvailable(): boolean {
  const active = getRedisClient();
  if (!active) return false;
  return active.status === 'ready';
}

export async function initRedis(): Promise<RedisClientLike | null> {
  const active = getRedisClient();
  if (!active) return null;
  if (active.status === 'ready') return active;

  try {
    if (typeof active.connect === 'function' && active.status === 'wait') {
      await active.connect();
    }
    return active;
  } catch (err) {
    logRedisErrorThrottled('startup_connect', err);
    return null;
  }
}

export async function closeRedis(): Promise<void> {
  const targetClient = overrideClient ?? client;
  overrideClient = null;
  client = null;
  reconnectExhausted = false;

  if (!targetClient) return;

  try {
    await Promise.race([
      targetClient.quit(),
      new Promise<void>((resolve) => {
        setTimeout(() => {
          targetClient.disconnect(false);
          resolve();
        }, 1000).unref?.();
      }),
    ]);
  } catch {
    try {
      targetClient.disconnect(false);
    } catch {
      /* ignore */
    }
  }
}

export function getRedisStatus(): RedisStatus {
  const url = getConfiguredRedisUrl();
  if (overrideClient) {
    return {
      configured: true,
      connected: overrideClient.status === 'ready',
      status: overrideClient.status,
      target: 'mock-redis',
    };
  }
  if (!url || env.isTest) {
    return {
      configured: Boolean(url),
      connected: false,
      status: env.isTest ? 'disabled_in_test' : 'not_configured',
    };
  }
  return {
    configured: true,
    connected: client?.status === 'ready',
    status: client?.status ?? 'not_initialized',
    target: sanitizeRedisTarget(url),
  };
}

export function setRedisClientForTesting(mock: RedisClientLike | null): void {
  overrideClient = mock;
  lastErrorLogAt = 0;
  suppressedErrorCount = 0;
  reconnectExhausted = false;
}

export function resetRedisClientForTesting(): void {
  overrideClient = null;
  client = null;
  lastErrorLogAt = 0;
  suppressedErrorCount = 0;
  reconnectExhausted = false;
}
