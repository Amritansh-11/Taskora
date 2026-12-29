import NodeCache from 'node-cache';

/**
 * Simple in-memory cache used for high-read endpoints (project list, activity feed).
 * Per-process — in a multi-instance deploy you'd swap this for Redis. The Cache contract
 * below is the only thing we depend on, so the swap is local.
 */
export interface Cache {
  get<T>(key: string): T | undefined;
  set<T>(key: string, value: T, ttlSeconds?: number): boolean;
  del(keys: string | string[]): number;
  /** Delete every key matching the prefix. */
  invalidatePrefix(prefix: string): number;
  flush(): void;
}

export const MAX_CACHE_KEYS = 1000;

const cache = new NodeCache({
  stdTTL: 30,
  useClones: true,
  checkperiod: 60,
  deleteOnExpire: true,
  maxKeys: MAX_CACHE_KEYS,
});

// Tracks LRU access order so bounded eviction never throws ECACHEFULL or drops hot entries first.
const keyOrder = new Set<string>();

cache.on('del', (key: string) => {
  keyOrder.delete(key);
});

cache.on('expired', (key: string) => {
  keyOrder.delete(key);
});

cache.on('flush', () => {
  keyOrder.clear();
  for (const listener of flushListeners) listener();
});

const flushListeners = new Set<() => void>();

export function onMemoryCacheFlush(listener: () => void): () => void {
  flushListeners.add(listener);
  return () => {
    flushListeners.delete(listener);
  };
}

function pruneExpiredKeys() {
  const now = Date.now();
  for (const k of cache.keys()) {
    const expiresAt = cache.getTtl(k);
    if (expiresAt !== undefined && expiresAt > 0 && expiresAt <= now) {
      cache.del(k);
      keyOrder.delete(k);
    }
  }
}

function makeRoomFor(key: string) {
  if (cache.has(key)) {
    cache.del(key);
    keyOrder.delete(key);
    return;
  }

  if (cache.getStats().keys < MAX_CACHE_KEYS) return;

  pruneExpiredKeys();

  while (cache.getStats().keys >= MAX_CACHE_KEYS) {
    const oldest = keyOrder.values().next().value as string | undefined;
    if (oldest) {
      cache.del(oldest);
      keyOrder.delete(oldest);
      continue;
    }
    const fallbackKey = cache.keys()[0];
    if (!fallbackKey) break;
    cache.del(fallbackKey);
  }
}

export const memoryCache: Cache = {
  get: (key) => {
    const value = cache.get(key);
    if (value !== undefined) {
      keyOrder.delete(key);
      keyOrder.add(key);
    }
    return value as any;
  },
  set: (key, value, ttl) => {
    try {
      makeRoomFor(key);
      const ok = cache.set(key, value, ttl as any);
      if (ok) {
        keyOrder.delete(key);
        keyOrder.add(key);
      }
      return ok;
    } catch {
      return false;
    }
  },
  del: (keys) => {
    const list = Array.isArray(keys) ? keys : [keys];
    for (const k of list) keyOrder.delete(k);
    return cache.del(keys as any);
  },
  invalidatePrefix(prefix) {
    const keys = cache.keys().filter((k) => k.startsWith(prefix));
    for (const k of keys) keyOrder.delete(k);
    return cache.del(keys);
  },
  flush: () => {
    keyOrder.clear();
    cache.flushAll();
  },
};

export function cacheKey(...parts: (string | number | undefined)[]): string {
  return parts.filter((p) => p !== undefined && p !== '').join(':');
}
