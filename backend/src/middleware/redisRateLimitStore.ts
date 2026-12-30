import type { ClientRateLimitInfo, IncrementResponse, Options, Store } from 'express-rate-limit';
import { getRedisClient, isRedisAvailable, logRedisErrorThrottled } from '../cache/redisClient';

export const DEFAULT_FALLBACK_MAX_KEYS = 5000;

interface FallbackEntry {
  totalHits: number;
  expiresAt: number;
}

/**
 * Bounded in-memory fallback store used whenever Redis is absent or temporarily unavailable.
 * Sweeps expired keys periodically and caps total keys to prevent memory exhaustion.
 */
export class BoundedMemoryRateLimitStore implements Store {
  readonly localKeys = true;
  readonly prefix: string;
  private readonly maxKeys: number;
  private windowMs = 60_000;
  private entries = new Map<string, FallbackEntry>();
  private cleanupTimer?: NodeJS.Timeout;

  constructor(opts: { prefix: string; maxKeys?: number }) {
    this.prefix = opts.prefix;
    this.maxKeys = opts.maxKeys ?? DEFAULT_FALLBACK_MAX_KEYS;
  }

  init(options: Options): void {
    this.windowMs = options.windowMs;
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
    const intervalMs = Math.min(Math.max(this.windowMs, 1000), 60_000);
    this.cleanupTimer = setInterval(() => this.pruneExpired(), intervalMs);
    this.cleanupTimer.unref?.();
  }

  get size(): number {
    return this.entries.size;
  }

  private pruneExpired(now = Date.now()): void {
    for (const [k, entry] of this.entries.entries()) {
      if (entry.expiresAt <= now) {
        this.entries.delete(k);
      }
    }
  }

  private ensureCapacity(now: number): void {
    if (this.entries.size < this.maxKeys) return;
    this.pruneExpired(now);
    while (this.entries.size >= this.maxKeys) {
      const oldestKey = this.entries.keys().next().value as string | undefined;
      if (!oldestKey) break;
      this.entries.delete(oldestKey);
    }
  }

  get(key: string): ClientRateLimitInfo | undefined {
    const now = Date.now();
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= now) {
      this.entries.delete(key);
      return undefined;
    }
    return {
      totalHits: entry.totalHits,
      resetTime: new Date(entry.expiresAt),
    };
  }

  increment(key: string): IncrementResponse {
    const now = Date.now();
    const existing = this.entries.get(key);
    if (existing && existing.expiresAt > now) {
      existing.totalHits += 1;
      return {
        totalHits: existing.totalHits,
        resetTime: new Date(existing.expiresAt),
      };
    }

    if (existing) {
      this.entries.delete(key);
    }
    this.ensureCapacity(now);

    const expiresAt = now + this.windowMs;
    this.entries.set(key, { totalHits: 1, expiresAt });
    return {
      totalHits: 1,
      resetTime: new Date(expiresAt),
    };
  }

  decrement(key: string): void {
    const now = Date.now();
    const existing = this.entries.get(key);
    if (!existing || existing.expiresAt <= now) {
      this.entries.delete(key);
      return;
    }
    existing.totalHits = Math.max(0, existing.totalHits - 1);
    if (existing.totalHits === 0) {
      this.entries.delete(key);
    }
  }

  resetKey(key: string): void {
    this.entries.delete(key);
  }

  resetAll(): void {
    this.entries.clear();
  }

  shutdown(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = undefined;
    }
    this.entries.clear();
  }
}

/**
 * express-rate-limit v7 Store backed by the shared Phase 2 Upstash Redis singleton,
 * failing over seamlessly to a bounded in-memory store when Redis is unavailable or errors.
 */
export class RedisRateLimitStore implements Store {
  readonly localKeys = false;
  readonly prefix: string;
  readonly fallback: BoundedMemoryRateLimitStore;
  private windowMs = 60_000;

  constructor(opts: { prefix: string; maxFallbackKeys?: number }) {
    this.prefix = opts.prefix;
    this.fallback = new BoundedMemoryRateLimitStore({
      prefix: opts.prefix,
      maxKeys: opts.maxFallbackKeys,
    });
  }

  init(options: Options): void {
    this.windowMs = options.windowMs;
    this.fallback.init(options);
  }

  private fullKey(key: string): string {
    return `${this.prefix}${key}`;
  }

  async get(key: string): Promise<ClientRateLimitInfo | undefined> {
    if (!isRedisAvailable()) {
      return this.fallback.get(key);
    }
    const redis = getRedisClient();
    if (!redis) {
      return this.fallback.get(key);
    }

    const fullKey = this.fullKey(key);
    try {
      const [rawHits, pttl] = await Promise.all([redis.get(fullKey), redis.pttl(fullKey)]);
      if (rawHits === null) return undefined;
      const totalHits = Number(rawHits);
      if (!Number.isFinite(totalHits) || totalHits <= 0) return undefined;
      const ttlMs = pttl > 0 ? pttl : this.windowMs;
      return {
        totalHits,
        resetTime: new Date(Date.now() + ttlMs),
      };
    } catch (err) {
      logRedisErrorThrottled('rate_limit_get', err);
      return this.fallback.get(key);
    }
  }

  private static readonly INCREMENT_LUA_SCRIPT = [
    'local current = redis.call("INCR", KEYS[1])',
    'local ttl = redis.call("PTTL", KEYS[1])',
    'if current == 1 or ttl <= 0 then',
    '  redis.call("PEXPIRE", KEYS[1], tonumber(ARGV[1]))',
    '  ttl = tonumber(ARGV[1])',
    'end',
    'return { current, ttl }',
  ].join('\n');

  private static readonly MAX_RESET_SCAN_ITERATIONS = 100;

  async increment(key: string): Promise<IncrementResponse> {
    if (!isRedisAvailable()) {
      return this.fallback.increment(key);
    }
    const redis = getRedisClient();
    if (!redis) {
      return this.fallback.increment(key);
    }

    const fullKey = this.fullKey(key);
    try {
      const result = await redis.eval(
        RedisRateLimitStore.INCREMENT_LUA_SCRIPT,
        1,
        fullKey,
        String(this.windowMs)
      );
      if (!Array.isArray(result) || result.length < 2) {
        throw new Error('Invalid Lua increment response');
      }
      const totalHits = Number(result[0]);
      const rawTtl = Number(result[1]);
      if (!Number.isFinite(totalHits) || totalHits < 1) {
        throw new Error('Invalid hit count in Lua increment response');
      }
      const ttlMs = Number.isFinite(rawTtl) && rawTtl > 0 ? rawTtl : this.windowMs;
      return {
        totalHits,
        resetTime: new Date(Date.now() + ttlMs),
      };
    } catch (err) {
      logRedisErrorThrottled('rate_limit_increment', err);
      return this.fallback.increment(key);
    }
  }

  async decrement(key: string): Promise<void> {
    if (!isRedisAvailable()) {
      this.fallback.decrement(key);
      return;
    }
    const redis = getRedisClient();
    if (!redis) {
      this.fallback.decrement(key);
      return;
    }

    const fullKey = this.fullKey(key);
    try {
      const remaining = await redis.decr(fullKey);
      if (remaining <= 0) {
        await redis.del(fullKey);
      }
    } catch (err) {
      logRedisErrorThrottled('rate_limit_decrement', err);
      this.fallback.decrement(key);
    }
  }

  async resetKey(key: string): Promise<void> {
    this.fallback.resetKey(key);
    if (!isRedisAvailable()) return;
    const redis = getRedisClient();
    if (!redis) return;

    try {
      await redis.del(this.fullKey(key));
    } catch (err) {
      logRedisErrorThrottled('rate_limit_reset', err);
    }
  }

  async resetAll(): Promise<void> {
    this.fallback.resetAll();

    if (!isRedisAvailable()) {
      return;
    }
    const redis = getRedisClient();
    if (!redis) {
      return;
    }

    try {
      let cursor = '0';
      let iterations = 0;
      const pattern = `${this.prefix}*`;

      do {
        const [nextCursor, keys] = await redis.scan(
          cursor,
          'MATCH',
          pattern,
          'COUNT',
          100
        );
        const scopedKeys = keys.filter((k) => k.startsWith(this.prefix));
        if (scopedKeys.length > 0) {
          await redis.del(...scopedKeys);
        }
        cursor = nextCursor;
        iterations += 1;
      } while (cursor !== '0' && iterations < RedisRateLimitStore.MAX_RESET_SCAN_ITERATIONS);

      if (cursor !== '0') {
        logRedisErrorThrottled(
          'rate_limit_reset_all_incomplete',
          new Error(
            `resetAll stopped after ${RedisRateLimitStore.MAX_RESET_SCAN_ITERATIONS} SCAN iterations with non-zero cursor; some rate-limit keys may remain`
          )
        );
      }
    } catch (err) {
      logRedisErrorThrottled('rate_limit_reset_all', err);
    }
  }

  shutdown(): void {
    this.fallback.shutdown();
  }
}
