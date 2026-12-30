import './setup';
import request from 'supertest';
import { createApp } from '../src/app';
import { cacheService } from '../src/cache/cacheService';
import { memoryCache } from '../src/cache/memoryCache';
import {
  closeRedis,
  getRedisClient,
  getRedisStatus,
  resetRedisClientForTesting,
  sanitizeRedisTarget,
  setRedisClientForTesting,
  type RedisClientLike,
} from '../src/cache/redisClient';
import { Project } from '../src/models/Project';
import { Invitation } from '../src/models/Invitation';
import { Sprint } from '../src/models/Sprint';

jest.mock('@aws-sdk/client-s3', () => ({
  S3Client: jest.fn(() => ({ send: jest.fn(async () => ({})) })),
  PutObjectCommand: jest.fn((input: unknown) => input),
  DeleteObjectCommand: jest.fn((input: unknown) => input),
  GetObjectCommand: jest.fn((input: unknown) => input),
}));

jest.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: jest.fn(async () => 'https://signed.s3.test/object?sig=1'),
}));

jest.mock('../src/config/cloudinary', () => ({
  getCloudinary: () => ({
    uploader: {
      upload_stream: (_opts: unknown, cb: (err: Error | null, res: unknown) => void) => ({
        end: (buf: Buffer) => {
          cb(null, {
            secure_url: `https://res.cloudinary.test/sync/fake-${Date.now()}.bin`,
            public_id: `sync/fake-${Date.now()}`,
            bytes: buf.length,
          });
        },
      }),
      destroy: async () => ({ result: 'ok' }),
    },
    utils: { api_sign_request: () => 'sig' },
  }),
}));

class InMemoryMockRedis implements RedisClientLike {
  status = 'ready';
  store = new Map<string, string>();
  ttls = new Map<string, number>();
  calls: string[] = [];
  failOn: { get?: boolean; set?: boolean; del?: boolean; incr?: boolean; scan?: boolean } = {};

  async get(key: string): Promise<string | null> {
    this.calls.push(`GET ${key}`);
    if (this.failOn.get) throw new Error('Simulated Redis GET failure');
    return this.store.get(key) ?? null;
  }

  async set(key: string, value: string, _expiryMode?: 'EX', time?: number): Promise<'OK' | null> {
    this.calls.push(`SET ${key}`);
    if (this.failOn.set) throw new Error('Simulated Redis SET failure');
    this.store.set(key, value);
    if (typeof time === 'number') this.ttls.set(key, time);
    return 'OK';
  }

  async del(...keys: string[]): Promise<number> {
    this.calls.push(`DEL ${keys.join(',')}`);
    if (this.failOn.del) throw new Error('Simulated Redis DEL failure');
    let removed = 0;
    for (const k of keys) {
      if (this.store.delete(k)) removed += 1;
      this.ttls.delete(k);
    }
    return removed;
  }

  async incr(key: string): Promise<number> {
    this.calls.push(`INCR ${key}`);
    if (this.failOn.incr) throw new Error('Simulated Redis INCR failure');
    const next = Number(this.store.get(key) ?? '0') + 1;
    this.store.set(key, String(next));
    return next;
  }

  async decr(key: string): Promise<number> {
    this.calls.push(`DECR ${key}`);
    const next = Number(this.store.get(key) ?? '0') - 1;
    this.store.set(key, String(next));
    return next;
  }

  async expire(key: string, seconds: number): Promise<number> {
    this.calls.push(`EXPIRE ${key} ${seconds}`);
    if (!this.store.has(key)) return 0;
    this.ttls.set(key, seconds);
    return 1;
  }

  async pexpire(key: string, milliseconds: number): Promise<number> {
    this.calls.push(`PEXPIRE ${key} ${milliseconds}`);
    if (!this.store.has(key)) return 0;
    this.ttls.set(key, Math.ceil(milliseconds / 1000));
    return 1;
  }

  async pttl(key: string): Promise<number> {
    this.calls.push(`PTTL ${key}`);
    if (!this.store.has(key)) return -2;
    const sec = this.ttls.get(key);
    return sec !== undefined ? sec * 1000 : -1;
  }

  async scan(cursor: string | number, ...args: (string | number)[]): Promise<[string, string[]]> {
    this.calls.push(`SCAN ${cursor}`);
    if (this.failOn.scan) throw new Error('Simulated Redis SCAN failure');
    const matchIdx = args.indexOf('MATCH');
    const pattern = matchIdx !== -1 ? String(args[matchIdx + 1] ?? '*') : '*';
    const prefix = pattern.endsWith('*') ? pattern.slice(0, -1) : pattern;
    const keys = Array.from(this.store.keys()).filter((k) => k.startsWith(prefix));
    return ['0', keys];
  }

  async eval(): Promise<unknown> {
    throw new Error('EVAL not used in cache-redis tests');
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

const app = createApp();

async function registerUser(name: string, email: string) {
  const res = await request(app).post('/api/auth/register').send({
    name,
    email,
    password: 'Password1',
  });
  return {
    token: res.body.data.accessToken as string,
    id: res.body.data.user.id as string,
  };
}

describe('Phase 2 optional Upstash Redis cache integration', () => {
  let mockRedis: InMemoryMockRedis;

  beforeEach(() => {
    memoryCache.flush();
    cacheService.resetMetricsForTesting();
    mockRedis = new InMemoryMockRedis();
    setRedisClientForTesting(mockRedis);
  });

  afterEach(async () => {
    await closeRedis();
    resetRedisClientForTesting();
  });

  it('keeps Redis completely optional when no client / REDIS_URL is active and sanitizes URL credentials', () => {
    resetRedisClientForTesting();
    expect(getRedisClient()).toBeNull();
    expect(getRedisStatus().connected).toBe(false);
    expect(sanitizeRedisTarget('rediss://default:secret-password@upstash.example.com:6379')).toBe(
      'rediss://upstash.example.com:6379',
    );
  });

  it('serves L1 hits, falls through L1 miss -> Redis hit -> MongoDB miss, and warms L1 on Redis hit', async () => {
    let loaderCalls = 0;
    const load = () =>
      cacheService.getOrSetScoped({
        scope: 'unit:test',
        subKey: 'item1',
        ttlSeconds: 30,
        loader: async () => {
          loaderCalls += 1;
          return { count: 42 };
        },
      });

    // 1. Cold miss -> MongoDB loader + populates L1 & Redis
    expect(await load()).toEqual({ count: 42 });
    expect(loaderCalls).toBe(1);
    expect(cacheService.getStatus().metrics.misses).toBe(1);
    expect(mockRedis.store.size).toBe(1);

    // 2. Warm L1 hit -> zero extra Redis GETs
    const callsBeforeL1 = mockRedis.calls.length;
    expect(await load()).toEqual({ count: 42 });
    expect(loaderCalls).toBe(1);
    expect(mockRedis.calls.length).toBe(callsBeforeL1);
    expect(cacheService.getStatus().metrics.memoryHits).toBe(1);

    // 3. Flush L1 (simulates fresh Render instance) -> hits Redis, warms L1, skips loader
    memoryCache.flush();
    expect(await load()).toEqual({ count: 42 });
    expect(loaderCalls).toBe(1);
    expect(cacheService.getStatus().metrics.redisHits).toBe(1);

    // 4. Subsequent read hits warmed L1 again
    expect(await load()).toEqual({ count: 42 });
    expect(cacheService.getStatus().metrics.memoryHits).toBe(2);
  });

  it('fails open when Redis GET, SET, DEL, or INCR errors occur or Redis disconnects/reconnects', async () => {
    const user = await registerUser('Resilient', 'redis-resilient@example.com');
    await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ name: 'Resilient Project' });

    // Simulate Redis GET & SET failure
    mockRedis.failOn.get = true;
    mockRedis.failOn.set = true;

    const listWhileBroken = await request(app)
      .get('/api/projects')
      .set('Authorization', `Bearer ${user.token}`);
    expect(listWhileBroken.status).toBe(200);
    expect(listWhileBroken.body.data).toHaveLength(1);
    expect(cacheService.getStatus().metrics.redisErrors).toBeGreaterThan(0);

    // Simulate Redis disconnect -> recovery
    mockRedis.failOn = {};
    mockRedis.status = 'reconnecting';
    const listDuringDisconnect = await request(app)
      .get('/api/projects')
      .set('Authorization', `Bearer ${user.token}`);
    expect(listDuringDisconnect.status).toBe(200);

    // Redis reconnects and invalidation fails -> DB write still succeeds
    mockRedis.status = 'ready';
    mockRedis.failOn.incr = true;
    mockRedis.failOn.del = true;
    const projectId = listWhileBroken.body.data[0]._id as string;

    const patchRes = await request(app)
      .patch(`/api/projects/${projectId}`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ name: 'Updated Despite Redis Error' });
    expect(patchRes.status).toBe(200);

    const freshList = await request(app)
      .get('/api/projects')
      .set('Authorization', `Bearer ${user.token}`);
    expect(freshList.status).toBe(200);
    expect(freshList.body.data[0].name).toBe('Updated Despite Redis Error');
  });

  it('rejects corrupt Redis payloads and avoids caching Mongoose Document instances or undefined', async () => {
    const user = await registerUser('DocCheck', 'redis-doc@example.com');
    const created = await Project.create({
      name: 'DirectDoc',
      owner: user.id,
      members: [{ user: user.id, role: 'admin' }],
    });

    expect(await cacheService.set('bad:doc', created, 30)).toBe(false);
    expect(await cacheService.set('bad:undef', undefined, 30)).toBe(false);
    expect(await cacheService.set('bad:err', new Error('nope'), 30)).toBe(false);

    // Corrupt Redis value directly
    await mockRedis.set('taskora:v2:corrupt:key', '{not-json');
    const res = await cacheService.get('corrupt:key');
    expect(res).toBeUndefined();
    expect(mockRedis.store.has('taskora:v2:corrupt:key')).toBe(false);
  });

  it('isolates user project keys, separates task filter keys, and never caches search queries', async () => {
    const userA = await registerUser('UserA', 'redis-ua@example.com');
    const userB = await registerUser('UserB', 'redis-ub@example.com');

    const projARes = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ name: 'UserA Private' });
    const projAId = projARes.body.data._id as string;

    await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${userB.token}`)
      .send({ name: 'UserB Private' });

    const listA = await request(app).get('/api/projects').set('Authorization', `Bearer ${userA.token}`);
    const listB = await request(app).get('/api/projects').set('Authorization', `Bearer ${userB.token}`);
    expect(listA.body.data.map((p: { name: string }) => p.name)).toEqual(['UserA Private']);
    expect(listB.body.data.map((p: { name: string }) => p.name)).toEqual(['UserB Private']);

    // Flush L1 so reads prove Redis keys are strictly user-isolated
    memoryCache.flush();
    const listAFromRedis = await request(app)
      .get('/api/projects')
      .set('Authorization', `Bearer ${userA.token}`);
    const listBFromRedis = await request(app)
      .get('/api/projects')
      .set('Authorization', `Bearer ${userB.token}`);
    expect(listAFromRedis.body.data.map((p: { name: string }) => p.name)).toEqual(['UserA Private']);
    expect(listBFromRedis.body.data.map((p: { name: string }) => p.name)).toEqual(['UserB Private']);

    // Distinct task filters produce distinct Redis keys
    await request(app)
      .post(`/api/projects/${projAId}/tasks`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ title: 'Todo Task', status: 'todo', priority: 'low' });
    await request(app)
      .post(`/api/projects/${projAId}/tasks`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ title: 'Done Task', status: 'completed', priority: 'critical' });

    const todoRes = await request(app)
      .get(`/api/projects/${projAId}/tasks?status=todo`)
      .set('Authorization', `Bearer ${userA.token}`);
    const completedRes = await request(app)
      .get(`/api/projects/${projAId}/tasks?status=completed`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(todoRes.body.data).toHaveLength(1);
    expect(todoRes.body.data[0].title).toBe('Todo Task');
    expect(completedRes.body.data).toHaveLength(1);
    expect(completedRes.body.data[0].title).toBe('Done Task');

    // Search queries must NOT write to Redis
    const storeCountBeforeSearch = mockRedis.store.size;
    const callsBeforeSearch = mockRedis.calls.length;
    await request(app)
      .get('/api/projects?search=UserA')
      .set('Authorization', `Bearer ${userA.token}`);
    await request(app)
      .get(`/api/projects/${projAId}/tasks?search=Todo`)
      .set('Authorization', `Bearer ${userA.token}`);
    await request(app)
      .get('/api/search?q=Todo')
      .set('Authorization', `Bearer ${userA.token}`);

    expect(mockRedis.store.size).toBe(storeCountBeforeSearch);
    expect(mockRedis.calls.length).toBe(callsBeforeSearch);
  });

  it('invalidates Redis keys via generation bump across member, task, sprint, and activity mutations without KEYS', async () => {
    const owner = await registerUser('Owner', 'redis-inv-owner@example.com');
    const member = await registerUser('Member', 'redis-inv-member@example.com');

    const projRes = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Redis Invalidations' });
    const projectId = projRes.body.data._id as string;

    // Invite + prime owner project list in Redis before acceptance
    await request(app)
      .post(`/api/projects/${projectId}/invites`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'redis-inv-member@example.com', role: 'member' });
    await request(app).get('/api/projects').set('Authorization', `Bearer ${owner.token}`);

    const inv = await Invitation.findOne({ project: projectId, email: 'redis-inv-member@example.com' });
    await request(app)
      .post(`/api/projects/invitations/${String(inv!._id)}/accept`)
      .set('Authorization', `Bearer ${member.token}`);

    // Clear L1 so read goes to Redis generation key
    memoryCache.flush();
    const ownerProjects = await request(app).get('/api/projects').set('Authorization', `Bearer ${owner.token}`);
    expect(ownerProjects.body.data[0].members).toHaveLength(2);

    // Prime sprint cache in Redis
    const sprintsBefore = await request(app)
      .get(`/api/projects/${projectId}/sprints`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(sprintsBefore.body.data).toHaveLength(0);

    // Create sprint -> invalidates sprint cache in Redis
    const sprintCreate = await request(app)
      .post(`/api/projects/${projectId}/sprints`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Sprint 1',
        startDate: '2026-01-01T00:00:00.000Z',
        endDate: '2026-01-14T00:00:00.000Z',
      });
    expect(sprintCreate.status).toBe(201);

    memoryCache.flush();
    const sprintsAfter = await request(app)
      .get(`/api/projects/${projectId}/sprints`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(sprintsAfter.body.data).toHaveLength(1);
    expect(sprintsAfter.body.data[0].name).toBe('Sprint 1');
    expect(await Sprint.countDocuments({ projectId })).toBe(1);

    // Prime task list and first-page activity in Redis
    await request(app)
      .get(`/api/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${owner.token}`);
    const actBefore = await request(app)
      .get(`/api/projects/${projectId}/activity?limit=20`)
      .set('Authorization', `Bearer ${owner.token}`);
    const initialActCount = actBefore.body.data.length;

    // Create task -> invalidates both task list and activity first-page caches in Redis
    await request(app)
      .post(`/api/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'Cached Invalidated Task' });

    memoryCache.flush();
    const tasksAfter = await request(app)
      .get(`/api/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(tasksAfter.body.data).toHaveLength(1);
    expect(tasksAfter.body.data[0].title).toBe('Cached Invalidated Task');

    const actAfter = await request(app)
      .get(`/api/projects/${projectId}/activity?limit=20`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(actAfter.body.data.length).toBeGreaterThan(initialActCount);
    expect(actAfter.body.data[0].action).toBe('task.created');

    // deleteByPrefix must use bounded SCAN and never KEYS
    await cacheService.deleteByPrefix(`tasks:${projectId}`);
    expect(mockRedis.calls.some((c) => c.startsWith('KEYS '))).toBe(false);
    expect(mockRedis.calls.some((c) => c.startsWith('SCAN '))).toBe(true);
  });
});
