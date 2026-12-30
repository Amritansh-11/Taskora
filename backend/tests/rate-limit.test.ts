import './setup';
import express, { type RequestHandler } from 'express';
import request from 'supertest';
import * as redisClientModule from '../src/cache/redisClient';
import {
  resetRedisClientForTesting,
  setRedisClientForTesting,
  type RedisClientLike,
} from '../src/cache/redisClient';
import { logger } from '../src/config/logger';
import {
  createAuthLimiter,
  createGlobalLimiter,
  createInviteLimiter,
  createUploadLimiter,
  getClientIp,
  normalizeClientIp,
  RATE_LIMIT_PREFIXES,
} from '../src/middleware/rateLimit';
import { BoundedMemoryRateLimitStore, RedisRateLimitStore } from '../src/middleware/redisRateLimitStore';

class TimedMockRedis implements RedisClientLike {
  status = 'ready';
  store = new Map<string, { value: string; expiresAt?: number }>();
  calls: string[] = [];
  failAll = false;
  private nowMs = Date.now();

  advanceTime(ms: number) {
    this.nowMs += ms;
  }

  private getEntry(key: string) {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt !== undefined && entry.expiresAt <= this.nowMs) {
      this.store.delete(key);
      return undefined;
    }
    return entry;
  }

  async get(key: string): Promise<string | null> {
    this.calls.push(`GET ${key}`);
    if (this.failAll) throw new Error('Redis GET error');
    return this.getEntry(key)?.value ?? null;
  }

  async set(key: string, value: string, _mode?: 'EX', time?: number): Promise<'OK' | null> {
    this.calls.push(`SET ${key}`);
    if (this.failAll) throw new Error('Redis SET error');
    this.store.set(key, {
      value,
      expiresAt: typeof time === 'number' ? this.nowMs + time * 1000 : undefined,
    });
    return 'OK';
  }

  async del(...keys: string[]): Promise<number> {
    this.calls.push(`DEL ${keys.join(',')}`);
    if (this.failAll) throw new Error('Redis DEL error');
    let count = 0;
    for (const k of keys) {
      if (this.store.delete(k)) count += 1;
    }
    return count;
  }

  async incr(key: string): Promise<number> {
    this.calls.push(`INCR ${key}`);
    if (this.failAll) throw new Error('Redis INCR error');
    const existing = this.getEntry(key);
    const next = Number(existing?.value ?? '0') + 1;
    this.store.set(key, { value: String(next), expiresAt: existing?.expiresAt });
    return next;
  }

  async decr(key: string): Promise<number> {
    this.calls.push(`DECR ${key}`);
    if (this.failAll) throw new Error('Redis DECR error');
    const existing = this.getEntry(key);
    const next = Number(existing?.value ?? '0') - 1;
    this.store.set(key, { value: String(next), expiresAt: existing?.expiresAt });
    return next;
  }

  async expire(key: string, seconds: number): Promise<number> {
    return this.pexpire(key, seconds * 1000);
  }

  async pexpire(key: string, milliseconds: number): Promise<number> {
    this.calls.push(`PEXPIRE ${key} ${milliseconds}`);
    if (this.failAll) throw new Error('Redis PEXPIRE error');
    const entry = this.getEntry(key);
    if (!entry) return 0;
    entry.expiresAt = this.nowMs + milliseconds;
    return 1;
  }

  async pttl(key: string): Promise<number> {
    this.calls.push(`PTTL ${key}`);
    if (this.failAll) throw new Error('Redis PTTL error');
    const entry = this.getEntry(key);
    if (!entry) return -2;
    if (entry.expiresAt === undefined) return -1;
    return Math.max(0, entry.expiresAt - this.nowMs);
  }

  async scan(cursor: string | number, ...args: (string | number)[]): Promise<[string, string[]]> {
    this.calls.push(`SCAN ${cursor}`);
    if (this.failAll) throw new Error('Redis SCAN error');
    const matchIdx = args.indexOf('MATCH');
    const pattern = matchIdx !== -1 ? String(args[matchIdx + 1] ?? '*') : '*';
    const prefix = pattern.endsWith('*') ? pattern.slice(0, -1) : pattern;
    const keys = Array.from(this.store.keys()).filter((k) => k.startsWith(prefix));
    return ['0', keys];
  }

  async eval(
    _script: string | Buffer,
    numkeys: number | string,
    ...args: (string | Buffer | number)[]
  ): Promise<unknown> {
    const key = String(args[0] ?? '');
    this.calls.push(`EVAL ${key}`);
    if (this.failAll) throw new Error('Redis EVAL error');
    if (Number(numkeys) !== 1 || !key) {
      throw new Error('TimedMockRedis.eval expects 1 key');
    }
    const windowMs = Number(args[1]);
    const existing = this.getEntry(key);
    const totalHits = Number(existing?.value ?? '0') + 1;
    let ttl =
      existing?.expiresAt !== undefined ? Math.max(0, existing.expiresAt - this.nowMs) : -1;
    let expiresAt = existing?.expiresAt;
    if (totalHits === 1 || ttl <= 0) {
      expiresAt = this.nowMs + windowMs;
      ttl = windowMs;
    }
    this.store.set(key, { value: String(totalHits), expiresAt });
    return [totalHits, ttl];
  }

  async quit(): Promise<string> {
    this.status = 'end';
    return 'OK';
  }

  disconnect(): void {
    this.status = 'end';
  }

  on(): this {
    return this;
  }
}

function buildTestApp(opts?: { authMax?: number; inviteMax?: number; uploadMax?: number; globalMax?: number }) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());

  const fakeAuth: RequestHandler = (req, _res, next) => {
    const uid = req.header('x-test-user-id');
    if (uid) req.user = { id: uid, email: 'user@example.com' };
    next();
  };

  const authLim = createAuthLimiter({
    windowMs: 60_000,
    max: opts?.authMax ?? 3,
    skip: () => false,
  });
  const inviteLim = createInviteLimiter({
    windowMs: 60_000,
    max: opts?.inviteMax ?? 2,
    skip: () => false,
  });
  const uploadLim = createUploadLimiter({
    windowMs: 60_000,
    max: opts?.uploadMax ?? 2,
    skip: () => false,
  });
  const globalLim = createGlobalLimiter({
    windowMs: 60_000,
    max: opts?.globalMax ?? 50,
    skip: () => false,
  });

  app.use(globalLim);

  const authRouter = express.Router();
  authRouter.post('/login', authLim, (_req, res) => res.json({ ok: true }));
  authRouter.post('/register', authLim, (_req, res) => res.status(201).json({ ok: true }));
  authRouter.post('/forgot-password', authLim, (_req, res) => res.json({ ok: true }));
  authRouter.post('/reset-password', authLim, (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRouter);

  const projectsRouter = express.Router();
  projectsRouter.use(fakeAuth);
  projectsRouter.post('/:projectId/invites', inviteLim, (_req, res) => res.status(201).json({ ok: true }));
  projectsRouter.post('/invitations/:invitationId/accept', inviteLim, (_req, res) => res.json({ ok: true }));
  app.use('/api/projects', projectsRouter);

  const filesRouter = express.Router({ mergeParams: true });
  filesRouter.use(fakeAuth);
  filesRouter.post('/', uploadLim, (_req, res) => res.status(201).json({ ok: true }));
  app.use('/api/projects/:projectId/files', filesRouter);

  app.get('/api/ping', (_req, res) => res.json({ ok: true }));

  return app;
}

describe('Phase 3 Redis-backed distributed rate limiting', () => {
  let mockRedis: TimedMockRedis;

  beforeEach(() => {
    mockRedis = new TimedMockRedis();
    setRedisClientForTesting(mockRedis);
  });

  afterEach(() => {
    resetRedisClientForTesting();
  });

  it('allows requests below limit, blocks exceeding requests with draft-7 headers, and resets after TTL expiration', async () => {
    const app = buildTestApp({ authMax: 3 });

    const r1 = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '203.0.113.10')
      .send({ password: 'SecretPassword123!' });
    const r2 = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '203.0.113.10')
      .send({ password: 'SecretPassword123!' });
    const r3 = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '203.0.113.10')
      .send({ password: 'SecretPassword123!' });

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(200);
    expect(r1.headers['ratelimit-policy']).toBe('3;w=60');
    expect(r1.headers['ratelimit']).toContain('limit=3, remaining=2');
    expect(r3.headers['ratelimit']).toContain('limit=3, remaining=0');

    // 4th attempt exceeds limit
    const r4 = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '203.0.113.10')
      .send({ password: 'SecretPassword123!' });
    expect(r4.status).toBe(429);
    expect(r4.body.error.code).toBe('RATE_LIMITED');
    expect(r4.headers['retry-after']).toBeTruthy();

    // Verify no secrets or passwords are stored in Redis keys
    const keys = Array.from(mockRedis.store.keys());
    expect(keys.some((k) => k.startsWith(RATE_LIMIT_PREFIXES.AUTH))).toBe(true);
    expect(keys.some((k) => k.includes('SecretPassword123'))).toBe(false);

    // Advance Redis TTL past 60s window -> counter expires and resets
    mockRedis.advanceTime(61_000);
    const afterExpiry = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '203.0.113.10')
      .send({ password: 'SecretPassword123!' });
    expect(afterExpiry.status).toBe(200);
    expect(afterExpiry.headers['ratelimit']).toContain('limit=3, remaining=2');
  });

  it('isolates counters by client IP, authenticated user ID, and route category', async () => {
    const app = buildTestApp({ authMax: 2, inviteMax: 2, uploadMax: 2 });

    // Exhaust Client A /login
    await request(app).post('/api/auth/login').set('X-Forwarded-For', '198.51.100.1');
    await request(app).post('/api/auth/login').set('X-Forwarded-For', '198.51.100.1');
    const clientALocked = await request(app).post('/api/auth/login').set('X-Forwarded-For', '198.51.100.1');
    expect(clientALocked.status).toBe(429);

    // Client B on /login is unaffected (different IP)
    const clientBOk = await request(app).post('/api/auth/login').set('X-Forwarded-For', '198.51.100.2');
    expect(clientBOk.status).toBe(200);

    // Client A on /register, /forgot-password, /reset-password is unaffected (different auth routes)
    expect((await request(app).post('/api/auth/register').set('X-Forwarded-For', '198.51.100.1')).status).toBe(201);
    expect((await request(app).post('/api/auth/forgot-password').set('X-Forwarded-For', '198.51.100.1')).status).toBe(200);
    expect((await request(app).post('/api/auth/reset-password').set('X-Forwarded-For', '198.51.100.1')).status).toBe(200);

    // Exhaust invite quota for User 1 across different projects (shares invite budget per user)
    await request(app)
      .post('/api/projects/507f1f77bcf86cd799439011/invites')
      .set('X-Forwarded-For', '198.51.100.50')
      .set('x-test-user-id', 'user-1');
    await request(app)
      .post('/api/projects/507f1f77bcf86cd799439012/invites')
      .set('X-Forwarded-For', '198.51.100.50')
      .set('x-test-user-id', 'user-1');
    const inviteBlocked = await request(app)
      .post('/api/projects/507f1f77bcf86cd799439013/invites')
      .set('X-Forwarded-For', '198.51.100.50')
      .set('x-test-user-id', 'user-1');
    expect(inviteBlocked.status).toBe(429);

    // User 2 behind the SAME NAT IP can still send invites (isolated by user.id)
    const user2InviteOk = await request(app)
      .post('/api/projects/507f1f77bcf86cd799439011/invites')
      .set('X-Forwarded-For', '198.51.100.50')
      .set('x-test-user-id', 'user-2');
    expect(user2InviteOk.status).toBe(201);

    // User 1 can still upload files (isolated category prefix: upload vs invite)
    const user1UploadOk = await request(app)
      .post('/api/projects/507f1f77bcf86cd799439011/files')
      .set('X-Forwarded-For', '198.51.100.50')
      .set('x-test-user-id', 'user-1');
    expect(user1UploadOk.status).toBe(201);

    // Verify category prefixes in Redis
    const keys = Array.from(mockRedis.store.keys());
    expect(keys.some((k) => k.startsWith(RATE_LIMIT_PREFIXES.INVITE))).toBe(true);
    expect(keys.some((k) => k.startsWith(RATE_LIMIT_PREFIXES.UPLOAD))).toBe(true);
    expect(keys.some((k) => k.startsWith(RATE_LIMIT_PREFIXES.GLOBAL))).toBe(true);
  });

  it('shares counters in Redis across multiple independent backend instances', async () => {
    const instanceA = buildTestApp({ authMax: 3 });
    const instanceB = buildTestApp({ authMax: 3 });

    expect((await request(instanceA).post('/api/auth/login').set('X-Forwarded-For', '192.0.2.44')).status).toBe(200);
    expect((await request(instanceB).post('/api/auth/login').set('X-Forwarded-For', '192.0.2.44')).status).toBe(200);
    expect((await request(instanceA).post('/api/auth/login').set('X-Forwarded-For', '192.0.2.44')).status).toBe(200);

    // 4th request hits instance B and is blocked via shared Redis counter
    const blockedOnB = await request(instanceB).post('/api/auth/login').set('X-Forwarded-For', '192.0.2.44');
    expect(blockedOnB.status).toBe(429);
  });

  it('falls back to bounded in-memory rate limiting when Redis fails or is disconnected, and recovers cleanly', async () => {
    const app = buildTestApp({ authMax: 2 });

    // Simulate Redis command failure -> falls back seamlessly and still enforces max=2
    mockRedis.failAll = true;
    expect((await request(app).post('/api/auth/login').set('X-Forwarded-For', '192.0.2.88')).status).toBe(200);
    expect((await request(app).post('/api/auth/login').set('X-Forwarded-For', '192.0.2.88')).status).toBe(200);
    expect((await request(app).post('/api/auth/login').set('X-Forwarded-For', '192.0.2.88')).status).toBe(429);

    // Simulate Redis missing / disconnected -> still enforces limits on another route
    resetRedisClientForTesting();
    expect((await request(app).post('/api/auth/register').set('X-Forwarded-For', '192.0.2.88')).status).toBe(201);
    expect((await request(app).post('/api/auth/register').set('X-Forwarded-For', '192.0.2.88')).status).toBe(201);
    expect((await request(app).post('/api/auth/register').set('X-Forwarded-For', '192.0.2.88')).status).toBe(429);

    // Redis reconnects & recovers -> counters resume via Redis cleanly
    mockRedis.failAll = false;
    mockRedis.status = 'ready';
    setRedisClientForTesting(mockRedis);

    const callsBefore = mockRedis.calls.length;
    const recovered = await request(app).post('/api/auth/forgot-password').set('X-Forwarded-For', '192.0.2.88');
    expect(recovered.status).toBe(200);
    expect(mockRedis.calls.length).toBeGreaterThan(callsBefore);
  });

  it('caps BoundedMemoryRateLimitStore size and self-heals missing TTL in RedisRateLimitStore', async () => {
    const memStore = new BoundedMemoryRateLimitStore({ prefix: 'test:', maxKeys: 5 });
    memStore.init({ windowMs: 1000 } as any);

    for (let i = 0; i < 20; i++) {
      memStore.increment(`ip:${i}`);
    }
    expect(memStore.size).toBe(5);
    memStore.shutdown();

    // Missing TTL in Redis (-1) self-heals on increment
    mockRedis.store.set('rl:heal:k1', { value: '2', expiresAt: undefined });
    const store = new RedisRateLimitStore({ prefix: 'rl:heal:' });
    store.init({ windowMs: 5000 } as any);
    const info = await store.increment('k1');
    expect(info.totalHits).toBe(3);
    expect(info.resetTime).toBeInstanceOf(Date);
    expect(info.resetTime!.getTime()).toBeGreaterThan(Date.now());
    expect(mockRedis.store.get('rl:heal:k1')?.expiresAt).toBeDefined();
    await store.decrement('k1');
    expect(mockRedis.store.get('rl:heal:k1')?.value).toBe('2');
    await store.resetKey('k1');
    expect(mockRedis.store.has('rl:heal:k1')).toBe(false);
    store.shutdown();
  });

  describe('IPv4, IPv6 (/56), IPv4-mapped IPv6, and malformed IP normalization', () => {
    it('normalizes IPv4, canonicalizes IPv6 into /56 subnets, unwraps mapped IPv4, and rejects malformed IPs', () => {
      // Standard IPv4
      expect(normalizeClientIp('203.0.113.10')).toBe('203.0.113.10');
      expect(normalizeClientIp(' 127.0.0.1 ')).toBe('127.0.0.1');

      // IPv4-mapped IPv6 across compressed, expanded, uppercase, dotted, and hex forms
      expect(normalizeClientIp('::ffff:203.0.113.10')).toBe('203.0.113.10');
      expect(normalizeClientIp('::FFFF:203.0.113.10')).toBe('203.0.113.10');
      expect(normalizeClientIp('0:0:0:0:0:ffff:203.0.113.10')).toBe('203.0.113.10');
      expect(normalizeClientIp('0000:0000:0000:0000:0000:ffff:203.0.113.10')).toBe('203.0.113.10');
      expect(normalizeClientIp('::ffff:cb00:710a')).toBe('203.0.113.10');
      expect(normalizeClientIp('0:0:0:0:0:ffff:cb00:710a')).toBe('203.0.113.10');
      expect(normalizeClientIp('0000:0000:0000:0000:0000:FFFF:CB00:710A')).toBe('203.0.113.10');

      // IPv6 canonicalization and /56 subnet grouping
      expect(normalizeClientIp('2001:0DB8:0001:0234:5678:9ABC:DEF0:0001')).toBe('2001:db8:1:200::/56');
      expect(normalizeClientIp('2001:db8:1:2ff::9999')).toBe('2001:db8:1:200::/56');
      expect(normalizeClientIp('2001:db8:1:300::1')).toBe('2001:db8:1:300::/56');
      expect(normalizeClientIp('2001:db8::1')).toBe('2001:db8::/56');
      expect(normalizeClientIp('::1')).toBe('::/56');
      expect(normalizeClientIp('0:0:0:0100::1')).toBe('0:0:0:100::/56');
      expect(normalizeClientIp('fe80::1ff:fe23:4567:890a%eth0')).toBe('fe80::/56');

      // Malformed inputs fail safely without throwing
      expect(normalizeClientIp(undefined)).toBe('unknown');
      expect(normalizeClientIp('')).toBe('unknown');
      expect(normalizeClientIp('   ')).toBe('unknown');
      expect(normalizeClientIp('not-an-ip')).toBe('unknown');
      expect(normalizeClientIp('999.999.999.999')).toBe('unknown');
      expect(normalizeClientIp('2001:db8:::1')).toBe('unknown');
      expect(normalizeClientIp('::ffff:999.0.0.1')).toBe('unknown');
      expect(normalizeClientIp('1.2.3.4:8080')).toBe('unknown');
      expect(normalizeClientIp('1.2.3.4, 5.6.7.8')).toBe('unknown');
      expect(normalizeClientIp('invalid%eth0')).toBe('unknown');

      expect(getClientIp({ ip: '0000:0000:0000:0000:0000:ffff:cb00:710a' } as any)).toBe('203.0.113.10');
      expect(getClientIp({ ip: undefined, socket: { remoteAddress: '2001:db8:abcd:ef12::42' } } as any)).toBe(
        '2001:db8:abcd:ef00::/56',
      );
    });

    it('shares Redis counters across equivalent IPv4 / mapped IPv6 and across IPv6 /56 addresses, while preserving user isolation', async () => {
      const app = buildTestApp({ authMax: 3, inviteMax: 2, uploadMax: 2 });

      // Mix IPv4, dotted mapped IPv6, and hex mapped IPv6 -> share 1 bucket (limit=3)
      expect((await request(app).post('/api/auth/login').set('X-Forwarded-For', '203.0.113.77')).status).toBe(200);
      expect((await request(app).post('/api/auth/login').set('X-Forwarded-For', '::ffff:203.0.113.77')).status).toBe(200);
      expect(
        (await request(app).post('/api/auth/login').set('X-Forwarded-For', '0000:0000:0000:0000:0000:ffff:cb00:714d'))
          .status,
      ).toBe(200);
      expect((await request(app).post('/api/auth/login').set('X-Forwarded-For', '0:0:0:0:0:ffff:203.0.113.77')).status).toBe(
        429,
      );

      // Different addresses inside same IPv6 /56 share 1 bucket (limit=3)
      expect(
        (await request(app).post('/api/auth/login').set('X-Forwarded-For', '2001:db8:aa:bb01::1')).status,
      ).toBe(200);
      expect(
        (await request(app).post('/api/auth/login').set('X-Forwarded-For', '2001:0DB8:00AA:BB99:1111:2222:3333:4444'))
          .status,
      ).toBe(200);
      expect(
        (await request(app).post('/api/auth/login').set('X-Forwarded-For', '2001:db8:aa:bbff::dead:beef')).status,
      ).toBe(200);
      expect(
        (await request(app).post('/api/auth/login').set('X-Forwarded-For', '2001:db8:aa:bb00::99')).status,
      ).toBe(429);

      // Address in adjacent IPv6 /56 subnet is isolated cleanly
      expect(
        (await request(app).post('/api/auth/login').set('X-Forwarded-For', '2001:db8:aa:bc00::1')).status,
      ).toBe(200);

      // Authenticated invite & upload keys still isolate by user ID even on the same IPv6 /56 subnet
      expect(
        (
          await request(app)
            .post('/api/projects/507f1f77bcf86cd799439011/invites')
            .set('X-Forwarded-For', '2001:db8:aa:bb01::1')
            .set('x-test-user-id', 'u-v6-a')
        ).status,
      ).toBe(201);
      expect(
        (
          await request(app)
            .post('/api/projects/507f1f77bcf86cd799439011/invites')
            .set('X-Forwarded-For', '2001:db8:aa:bb01::1')
            .set('x-test-user-id', 'u-v6-a')
        ).status,
      ).toBe(201);
      expect(
        (
          await request(app)
            .post('/api/projects/507f1f77bcf86cd799439011/invites')
            .set('X-Forwarded-For', '2001:db8:aa:bb01::1')
            .set('x-test-user-id', 'u-v6-a')
        ).status,
      ).toBe(429);

      expect(
        (
          await request(app)
            .post('/api/projects/507f1f77bcf86cd799439011/invites')
            .set('X-Forwarded-For', '2001:db8:aa:bb01::1')
            .set('x-test-user-id', 'u-v6-b')
        ).status,
      ).toBe(201);

      expect(
        (
          await request(app)
            .post('/api/projects/507f1f77bcf86cd799439011/files')
            .set('X-Forwarded-For', '2001:db8:aa:bb01::1')
            .set('x-test-user-id', 'u-v6-a')
        ).status,
      ).toBe(201);

      // Unauthenticated IP fallback on invite/upload routes normalizes IPv6 /56 & handles malformed IPs cleanly
      expect(
        (await request(app).post('/api/projects/507f1f77bcf86cd799439011/files').set('X-Forwarded-For', '2001:db8:cc:dd01::1'))
          .status,
      ).toBe(201);
      expect(
        (await request(app).post('/api/projects/507f1f77bcf86cd799439011/files').set('X-Forwarded-For', '2001:db8:cc:ddff::2'))
          .status,
      ).toBe(201);
      expect(
        (await request(app).post('/api/projects/507f1f77bcf86cd799439011/files').set('X-Forwarded-For', '2001:db8:cc:dd55::3'))
          .status,
      ).toBe(429);

      const keys = Array.from(mockRedis.store.keys());
      expect(keys.some((k) => k.includes('ip:203.0.113.77'))).toBe(true);
      expect(keys.some((k) => k.includes('ip:2001:db8:aa:bb00::/56'))).toBe(true);
      expect(keys.some((k) => k.includes(':u:u-v6-a'))).toBe(true);
    });
  });

  describe('RedisRateLimitStore atomic Lua increment and prefix-scoped resetAll', () => {
    const createTestStore = (prefix: string, windowMs = 60_000) => {
      const store = new RedisRateLimitStore({ prefix });
      store.init({ windowMs } as Parameters<RedisRateLimitStore['init']>[0]);
      return store;
    };

    it('atomically increments counter and assigns TTL in a single EVAL call', async () => {
      const store = createTestStore(RATE_LIMIT_PREFIXES.AUTH, 60_000);
      mockRedis.calls = [];

      const before = Date.now();
      const first = await store.increment('atomic-client');
      const second = await store.increment('atomic-client');

      expect(first.totalHits).toBe(1);
      expect(second.totalHits).toBe(2);
      expect(first.resetTime?.getTime()).toBeGreaterThanOrEqual(before + 59_000);

      const fullKey = `${RATE_LIMIT_PREFIXES.AUTH}atomic-client`;
      expect(await mockRedis.pttl(fullKey)).toBe(60_000);
      expect(mockRedis.calls.filter((c) => c.startsWith('EVAL '))).toHaveLength(2);
      expect(mockRedis.calls.some((c) => c.startsWith('INCR '))).toBe(false);
      expect(mockRedis.calls.some((c) => c.startsWith('PEXPIRE '))).toBe(false);
    });

    it('preserves exact hit count and fixed window TTL under concurrent increments', async () => {
      const store = createTestStore(RATE_LIMIT_PREFIXES.AUTH, 45_000);
      mockRedis.calls = [];

      const results = await Promise.all(
        Array.from({ length: 12 }, () => store.increment('concurrent-user'))
      );

      const hits = results.map((r) => r.totalHits).sort((a, b) => a - b);
      expect(hits).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);

      const fullKey = `${RATE_LIMIT_PREFIXES.AUTH}concurrent-user`;
      expect(await mockRedis.get(fullKey)).toBe('12');
      expect(await mockRedis.pttl(fullKey)).toBe(45_000);
    });

    it('repairs missing TTL atomically when existing key has no expiry', async () => {
      const store = createTestStore(RATE_LIMIT_PREFIXES.AUTH, 30_000);
      const fullKey = `${RATE_LIMIT_PREFIXES.AUTH}stale-no-ttl`;
      mockRedis.store.set(fullKey, { value: '4', expiresAt: undefined });

      expect(await mockRedis.pttl(fullKey)).toBe(-1);

      const res = await store.increment('stale-no-ttl');
      expect(res.totalHits).toBe(5);
      expect(await mockRedis.pttl(fullKey)).toBe(30_000);
    });

    it('falls back to bounded memory store when Redis EVAL throws an error', async () => {
      const store = createTestStore(RATE_LIMIT_PREFIXES.AUTH, 60_000);
      mockRedis.failAll = true;

      const r1 = await store.increment('eval-error-client');
      const r2 = await store.increment('eval-error-client');

      expect(r1.totalHits).toBe(1);
      expect(r2.totalHits).toBe(2);
      expect(mockRedis.store.size).toBe(0);
    });

    it('resetAll clears Redis and fallback keys for its own prefix across SCAN batches', async () => {
      const store = createTestStore(RATE_LIMIT_PREFIXES.AUTH, 60_000);

      // Seed both fallback memory and Redis entries
      mockRedis.failAll = true;
      await store.increment('fallback-user');
      mockRedis.failAll = false;

      await store.increment('user-a');
      await store.increment('user-b');
      await store.increment('user-c');

      const scanSpy = jest
        .spyOn(mockRedis, 'scan')
        .mockResolvedValueOnce(['1', [`${RATE_LIMIT_PREFIXES.AUTH}user-a`, `${RATE_LIMIT_PREFIXES.AUTH}user-b`]])
        .mockResolvedValueOnce(['0', [`${RATE_LIMIT_PREFIXES.AUTH}user-c`]]);

      await store.resetAll();

      expect(scanSpy).toHaveBeenCalledTimes(2);
      expect(scanSpy).toHaveBeenNthCalledWith(1, '0', 'MATCH', `${RATE_LIMIT_PREFIXES.AUTH}*`, 'COUNT', 100);
      expect(scanSpy).toHaveBeenNthCalledWith(2, '1', 'MATCH', `${RATE_LIMIT_PREFIXES.AUTH}*`, 'COUNT', 100);
      scanSpy.mockRestore();

      expect(Array.from(mockRedis.store.keys()).filter((k) => k.startsWith(RATE_LIMIT_PREFIXES.AUTH))).toEqual([]);

      // Both Redis and fallback counters start from 1 after resetAll
      expect((await store.increment('user-a')).totalHits).toBe(1);
      mockRedis.failAll = true;
      expect((await store.increment('fallback-user')).totalHits).toBe(1);
    });

    it('resetAll does not delete keys belonging to other rate-limit prefixes or Taskora caches', async () => {
      const authStore = createTestStore(RATE_LIMIT_PREFIXES.AUTH, 60_000);
      const uploadStore = createTestStore(RATE_LIMIT_PREFIXES.UPLOAD, 60_000);

      await authStore.increment('ip:203.0.113.9');
      await uploadStore.increment('u:user-99');
      await mockRedis.set('taskora:v1:projects:user-99', '{"ok":true}', 'EX', 60);
      await mockRedis.set('other:service:key', 'keep-me', 'EX', 60);

      // Even if a buggy/stubbed SCAN returns an unrelated key, store guards deletion by prefix
      const scanSpy = jest
        .spyOn(mockRedis, 'scan')
        .mockResolvedValueOnce([
          '0',
          [
            `${RATE_LIMIT_PREFIXES.AUTH}ip:203.0.113.9`,
            `${RATE_LIMIT_PREFIXES.UPLOAD}u:user-99`,
            'taskora:v1:projects:user-99',
          ],
        ]);

      await authStore.resetAll();
      scanSpy.mockRestore();

      expect(await mockRedis.get(`${RATE_LIMIT_PREFIXES.AUTH}ip:203.0.113.9`)).toBeNull();
      expect(await mockRedis.get(`${RATE_LIMIT_PREFIXES.UPLOAD}u:user-99`)).toBe('1');
      expect(await mockRedis.get('taskora:v1:projects:user-99')).toBe('{"ok":true}');
      expect(await mockRedis.get('other:service:key')).toBe('keep-me');
    });

    it('resetAll succeeds safely when Redis is unavailable or throws errors', async () => {
      const store = createTestStore(RATE_LIMIT_PREFIXES.AUTH, 60_000);

      // Populate fallback store while Redis fails
      mockRedis.failAll = true;
      await store.increment('offline-client');
      await expect(store.resetAll()).resolves.toBeUndefined();
      expect((await store.increment('offline-client')).totalHits).toBe(1);

      // Also verify when Redis client is completely unset (unavailable)
      resetRedisClientForTesting();
      await expect(store.resetAll()).resolves.toBeUndefined();
      expect((await store.increment('offline-client')).totalHits).toBe(1);
    });

    it('stops at 100 SCAN iterations and logs throttled warning when cursor stays non-zero', async () => {
      const store = createTestStore(RATE_LIMIT_PREFIXES.AUTH, 60_000);
      await mockRedis.set('taskora:v1:rl:upload:keep-me', '1', 'EX', 60);

      let callCount = 0;
      const scanSpy = jest.spyOn(mockRedis, 'scan').mockImplementation(async () => {
        callCount += 1;
        return [`cursor-${callCount}`, []];
      });
      const throttledLogSpy = jest.spyOn(redisClientModule, 'logRedisErrorThrottled');
      const warnSpy = jest.spyOn(logger, 'warn').mockImplementation(() => logger);

      try {
        await store.resetAll();

        expect(scanSpy).toHaveBeenCalledTimes(100);
        expect(throttledLogSpy).toHaveBeenCalledTimes(1);
        expect(throttledLogSpy).toHaveBeenCalledWith(
          'rate_limit_reset_all_incomplete',
          expect.objectContaining({
            message: expect.stringContaining('100 SCAN iterations'),
          })
        );
        expect(warnSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            context: 'rate_limit_reset_all_incomplete',
            error: expect.stringContaining('non-zero cursor'),
          }),
          expect.any(String)
        );
        expect(await mockRedis.get('taskora:v1:rl:upload:keep-me')).toBe('1');
      } finally {
        scanSpy.mockRestore();
        throttledLogSpy.mockRestore();
        warnSpy.mockRestore();
      }
    });
  });
});
