import { createHash } from 'node:crypto';
import { logger } from '../config/logger';
import { cacheKey, memoryCache, onMemoryCacheFlush } from './memoryCache';
import {
  getRedisClient,
  getRedisStatus,
  isRedisAvailable,
  logRedisErrorThrottled,
  type RedisStatus,
} from './redisClient';

export const CACHE_PREFIX = 'taskora:v2';

export const CACHE_TTL = {
  PROJECT_LIST: 30,
  TASK_LIST: 15,
  SPRINT_LIST: 30,
  ACTIVITY_FIRST_PAGE: 15,
  VERSION_KEY: 86_400,
} as const;

const MAX_SCAN_ITERATIONS = 50;
const MAX_LOCAL_EPOCHS = 2000;

export interface CacheMetrics {
  memoryHits: number;
  redisHits: number;
  misses: number;
  redisErrors: number;
  invalidations: number;
}

export interface CacheStatusReport {
  redis: RedisStatus;
  metrics: CacheMetrics;
}

const metrics: CacheMetrics = {
  memoryHits: 0,
  redisHits: 0,
  misses: 0,
  redisErrors: 0,
  invalidations: 0,
};

// Monotonic per-process epoch counters ensure in-flight DB reads cannot populate
// L1 memoryCache after an invalidation happened while MongoDB was executing.
const localEpochs = new Map<string, number>();

onMemoryCacheFlush(() => {
  localEpochs.clear();
});

function getLocalEpoch(scope: string): number {
  return localEpochs.get(scope) ?? 0;
}

function bumpLocalEpoch(scope: string): number {
  const next = getLocalEpoch(scope) + 1;
  localEpochs.delete(scope);
  localEpochs.set(scope, next);
  if (localEpochs.size > MAX_LOCAL_EPOCHS) {
    const oldest = localEpochs.keys().next().value as string | undefined;
    if (oldest) localEpochs.delete(oldest);
  }
  return next;
}

function namespacedKey(key: string): string {
  return `${CACHE_PREFIX}:${key}`;
}

function versionKeyFor(scope: string): string {
  return `${CACHE_PREFIX}:ver:${scope}`;
}

export function hashCacheParts(...parts: (string | number | undefined)[]): string {
  const raw = cacheKey(...parts);
  if (raw.length <= 64) return raw || 'default';
  return createHash('sha1').update(raw).digest('hex').slice(0, 16);
}

function toJsonSafeClone<T>(value: T): T | undefined {
  if (value === undefined || value === null) return undefined;
  if (value instanceof Error) return undefined;
  // Reject Mongoose Document instances directly (callers must pass plain/lean data).
  if (typeof value === 'object' && typeof (value as { toObject?: unknown }).toObject === 'function') {
    return undefined;
  }
  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch {
    return undefined;
  }
}

async function getRedisScopeGeneration(scope: string): Promise<string> {
  if (!isRedisAvailable()) return '0';
  const redis = getRedisClient();
  if (!redis) return '0';

  try {
    const val = await redis.get(versionKeyFor(scope));
    return val ?? '0';
  } catch (err) {
    metrics.redisErrors += 1;
    logRedisErrorThrottled('get_scope_version', err);
    return '0';
  }
}

async function readValidatedFromRedis<T>(
  fullKey: string,
  context: string,
  validate?: (v: unknown) => v is T,
): Promise<T | undefined> {
  const redis = getRedisClient();
  if (!redis) return undefined;

  try {
    const raw = await redis.get(fullKey);
    if (!raw) return undefined;

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      await redis.del(fullKey).catch(() => undefined);
      return undefined;
    }

    if (parsed === undefined || parsed === null || (validate && !validate(parsed))) {
      await redis.del(fullKey).catch(() => undefined);
      return undefined;
    }

    return parsed as T;
  } catch (err) {
    metrics.redisErrors += 1;
    logRedisErrorThrottled(context, err);
    return undefined;
  }
}

export const cacheService = {
  async get<T>(key: string, validate?: (v: unknown) => v is T): Promise<T | undefined> {
    const l1Hit = memoryCache.get<T>(key);
    if (l1Hit !== undefined) {
      if (!validate || validate(l1Hit)) {
        metrics.memoryHits += 1;
        return l1Hit;
      }
      memoryCache.del(key);
    }

    if (!isRedisAvailable()) return undefined;
    const parsed = await readValidatedFromRedis<T>(namespacedKey(key), 'get', validate);
    if (parsed === undefined) return undefined;

    metrics.redisHits += 1;
    memoryCache.set(key, parsed);
    return toJsonSafeClone(parsed);
  },

  async set<T>(key: string, value: T, ttlSeconds: number): Promise<boolean> {
    const safe = toJsonSafeClone(value);
    if (safe === undefined) return false;

    const memOk = memoryCache.set(key, safe, ttlSeconds);

    if (!isRedisAvailable()) return memOk;
    const redis = getRedisClient();
    if (!redis) return memOk;

    try {
      await redis.set(namespacedKey(key), JSON.stringify(safe), 'EX', Math.max(1, Math.ceil(ttlSeconds)));
    } catch (err) {
      metrics.redisErrors += 1;
      logRedisErrorThrottled('set', err);
    }
    return memOk;
  },

  async delete(keys: string | string[]): Promise<void> {
    const list = Array.isArray(keys) ? keys : [keys];
    if (list.length === 0) return;

    memoryCache.del(list);

    if (!isRedisAvailable()) return;
    const redis = getRedisClient();
    if (!redis) return;

    try {
      await redis.del(...list.map(namespacedKey));
    } catch (err) {
      metrics.redisErrors += 1;
      logRedisErrorThrottled('del', err);
    }
  },

  async deleteByPrefix(prefix: string): Promise<void> {
    memoryCache.invalidatePrefix(prefix);

    if (!isRedisAvailable()) return;
    const redis = getRedisClient();
    if (!redis) return;

    const pattern = `${namespacedKey(prefix)}*`;
    try {
      let cursor = '0';
      let iterations = 0;
      do {
        const [nextCursor, foundKeys] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
        if (foundKeys.length > 0) {
          await redis.del(...foundKeys);
        }
        cursor = nextCursor;
        iterations += 1;
      } while (cursor !== '0' && iterations < MAX_SCAN_ITERATIONS);
    } catch (err) {
      metrics.redisErrors += 1;
      logRedisErrorThrottled('delete_by_prefix', err);
    }
  },

  /**
   * Cache-aside loader using L1 (NodeCache) -> L2 (Upstash Redis) -> MongoDB loader.
   * L1 is checked first with zero Redis network latency; scope generation tokens
   * ensure Redis invalidations never require KEYS/SCAN and in-flight DB reads cannot
   * overwrite newer mutations.
   */
  async getOrSetScoped<T>(opts: {
    scope: string;
    subKey: string;
    ttlSeconds: number;
    validate?: (v: unknown) => v is T;
    loader: () => Promise<T>;
  }): Promise<T> {
    const startEpoch = getLocalEpoch(opts.scope);
    const l1Key = `${opts.scope}:e${startEpoch}:${opts.subKey}`;

    const l1Hit = memoryCache.get<T>(l1Key);
    if (l1Hit !== undefined && (!opts.validate || opts.validate(l1Hit))) {
      metrics.memoryHits += 1;
      logger.debug({ scope: opts.scope }, 'Cache L1 hit');
      return l1Hit;
    }

    let redisGen = '0';
    if (isRedisAvailable()) {
      redisGen = await getRedisScopeGeneration(opts.scope);
      const redisKey = `${opts.scope}:g${redisGen}:${opts.subKey}`;
      const parsed = await readValidatedFromRedis<T>(
        namespacedKey(redisKey),
        'get_scoped',
        opts.validate,
      );
      if (parsed !== undefined) {
        metrics.redisHits += 1;
        logger.debug({ scope: opts.scope }, 'Cache Redis hit');
        if (getLocalEpoch(opts.scope) === startEpoch) {
          memoryCache.set(l1Key, parsed, opts.ttlSeconds);
        }
        return toJsonSafeClone(parsed) as T;
      }
    }

    metrics.misses += 1;
    logger.debug({ scope: opts.scope }, 'Cache miss');
    const fresh = await opts.loader();
    const safe = toJsonSafeClone(fresh);

    // Only populate caches if no local invalidation occurred during the DB read.
    if (safe !== undefined && getLocalEpoch(opts.scope) === startEpoch) {
      memoryCache.set(l1Key, safe, opts.ttlSeconds);

      if (isRedisAvailable()) {
        const redis = getRedisClient();
        if (redis) {
          const redisKey = `${opts.scope}:g${redisGen}:${opts.subKey}`;
          try {
            await redis.set(
              namespacedKey(redisKey),
              JSON.stringify(safe),
              'EX',
              Math.max(1, Math.ceil(opts.ttlSeconds)),
            );
          } catch (err) {
            metrics.redisErrors += 1;
            logRedisErrorThrottled('set_scoped', err);
          }
        }
      }
    }

    return (safe !== undefined ? safe : fresh) as T;
  },

  async invalidateScope(scope: string): Promise<void> {
    metrics.invalidations += 1;
    bumpLocalEpoch(scope);
    memoryCache.invalidatePrefix(`${scope}:`);

    logger.debug({ scope }, 'Cache scope invalidated');

    if (!isRedisAvailable()) return;
    const redis = getRedisClient();
    if (!redis) return;

    const verKey = versionKeyFor(scope);
    try {
      await redis.incr(verKey);
      await redis.expire(verKey, CACHE_TTL.VERSION_KEY);
    } catch (err) {
      metrics.redisErrors += 1;
      logRedisErrorThrottled('invalidate_scope', err);
    }
  },

  getStatus(): CacheStatusReport {
    return {
      redis: getRedisStatus(),
      metrics: { ...metrics },
    };
  },

  resetMetricsForTesting(): void {
    metrics.memoryHits = 0;
    metrics.redisHits = 0;
    metrics.misses = 0;
    metrics.redisErrors = 0;
    metrics.invalidations = 0;
    localEpochs.clear();
  },
};
