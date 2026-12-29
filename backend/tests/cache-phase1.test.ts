import './setup';
import request from 'supertest';

const mockS3Send = jest.fn(async (_cmd?: unknown) => ({}));

jest.mock('@aws-sdk/client-s3', () => ({
  S3Client: jest.fn(() => ({ send: (cmd: unknown) => mockS3Send(cmd) })),
  PutObjectCommand: jest.fn((input: unknown) => ({ __command: 'PutObjectCommand', input })),
  DeleteObjectCommand: jest.fn((input: unknown) => ({ __command: 'DeleteObjectCommand', input })),
  GetObjectCommand: jest.fn((input: unknown) => ({ __command: 'GetObjectCommand', input })),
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

import { createApp } from '../src/app';
import { MAX_CACHE_KEYS, memoryCache } from '../src/cache/memoryCache';
import { Invitation } from '../src/models/Invitation';
import { Notification } from '../src/models/Notification';
import { Task } from '../src/models/Task';
import { Activity } from '../src/models/Activity';
import { addComment as addTaskLegacyComment } from '../src/controllers/taskController';
import { listTasks } from '../src/services/taskService';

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

describe('Phase 1 cache correctness, bounds, queries, and indexes', () => {
  beforeEach(() => {
    memoryCache.flush();
    mockS3Send.mockClear();
  });

  describe('memoryCache safety & bounds', () => {
    it('enforces MAX_CACHE_KEYS via LRU eviction without throwing ECACHEFULL', () => {
      for (let i = 0; i < MAX_CACHE_KEYS + 50; i++) {
        // Touch key:0 repeatedly on iteration 500 so it stays hot while older cold keys evict.
        if (i === 500) {
          memoryCache.get('key:0');
        }
        const ok = memoryCache.set(`key:${i}`, { index: i }, 60);
        expect(ok).toBe(true);
      }

      expect(memoryCache.get<{ index: number }>('key:0')?.index).toBe(0);
      expect(memoryCache.get('key:1')).toBeUndefined();
      expect(memoryCache.get<{ index: number }>(`key:${MAX_CACHE_KEYS + 49}`)?.index).toBe(
        MAX_CACHE_KEYS + 49,
      );
    });

    it('clones cached objects to prevent external mutation and honors TTL expiry', async () => {
      const payload = { items: [{ title: 'Original' }] };
      memoryCache.set('clone-check', payload, 30);

      const first = memoryCache.get<typeof payload>('clone-check')!;
      first.items[0]!.title = 'Mutated';

      const second = memoryCache.get<typeof payload>('clone-check')!;
      expect(second.items[0]!.title).toBe('Original');

      memoryCache.set('short-ttl', { ok: true }, 0.05);
      await new Promise((r) => setTimeout(r, 80));
      expect(memoryCache.get('short-ttl')).toBeUndefined();
    });
  });

  describe('multi-user project list invalidation', () => {
    it('invalidates cached project lists for all affected members on update, member add/role/remove, and delete', async () => {
      const owner = await registerUser('Owner', 'p1-owner@example.com');
      const member = await registerUser('Member', 'p1-member@example.com');

      const created = await request(app)
        .post('/api/projects')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'Alpha Board', description: 'Initial' });
      const projectId = created.body.data._id as string;

      // Invite and accept as member
      const invRes = await request(app)
        .post(`/api/projects/${projectId}/invites`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ email: 'p1-member@example.com', role: 'member' });
      expect(invRes.status).toBe(201);

      const inv = await Invitation.findOne({ project: projectId, email: 'p1-member@example.com' });
      // Prime owner's cached project list BEFORE acceptance
      const ownerBeforeAccept = await request(app)
        .get('/api/projects?status=active')
        .set('Authorization', `Bearer ${owner.token}`);
      expect(ownerBeforeAccept.body.data[0].members).toHaveLength(1);

      const acceptRes = await request(app)
        .post(`/api/projects/invitations/${String(inv!._id)}/accept`)
        .set('Authorization', `Bearer ${member.token}`);
      expect(acceptRes.status).toBe(200);

      // Owner's cached list should be invalidated so new member appears immediately
      const ownerAfterAccept = await request(app)
        .get('/api/projects?status=active')
        .set('Authorization', `Bearer ${owner.token}`);
      expect(ownerAfterAccept.body.data[0].members).toHaveLength(2);

      // Prime member's project list cache
      const memberListBefore = await request(app)
        .get('/api/projects?status=active')
        .set('Authorization', `Bearer ${member.token}`);
      expect(memberListBefore.body.data[0].name).toBe('Alpha Board');

      // Owner updates project name -> member's cache must invalidate
      const updateRes = await request(app)
        .patch(`/api/projects/${projectId}`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'Alpha Board Renamed' });
      expect(updateRes.status).toBe(200);

      const memberListAfterUpdate = await request(app)
        .get('/api/projects?status=active')
        .set('Authorization', `Bearer ${member.token}`);
      expect(memberListAfterUpdate.body.data[0].name).toBe('Alpha Board Renamed');

      // Owner changes member role -> member's cache must invalidate
      const roleRes = await request(app)
        .patch(`/api/projects/${projectId}/members/${member.id}`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ role: 'viewer' });
      expect(roleRes.status).toBe(200);

      const memberListAfterRole = await request(app)
        .get('/api/projects?status=active')
        .set('Authorization', `Bearer ${member.token}`);
      const updatedMemberEntry = memberListAfterRole.body.data[0].members.find(
        (m: { user: { _id: string } }) => m.user._id === member.id,
      );
      expect(updatedMemberEntry.role).toBe('viewer');

      // Remove member -> removed member's project list cache must invalidate immediately
      const removeRes = await request(app)
        .delete(`/api/projects/${projectId}/members/${member.id}`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(removeRes.status).toBe(200);

      const memberListAfterRemove = await request(app)
        .get('/api/projects?status=active')
        .set('Authorization', `Bearer ${member.token}`);
      expect(memberListAfterRemove.body.data).toHaveLength(0);

      // Re-invite + delete project -> all members' caches must invalidate
      await request(app)
        .post(`/api/projects/${projectId}/invites`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ email: 'p1-member@example.com', role: 'member' });
      const inv2 = await Invitation.findOne({
        project: projectId,
        email: 'p1-member@example.com',
        status: 'pending',
      });
      await request(app)
        .post(`/api/projects/invitations/${String(inv2!._id)}/accept`)
        .set('Authorization', `Bearer ${member.token}`);

      // Prime both caches
      await request(app).get('/api/projects?status=active').set('Authorization', `Bearer ${owner.token}`);
      const memberWarm = await request(app)
        .get('/api/projects?status=active')
        .set('Authorization', `Bearer ${member.token}`);
      expect(memberWarm.body.data).toHaveLength(1);

      const delRes = await request(app)
        .delete(`/api/projects/${projectId}`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(delRes.status).toBe(204);

      const memberAfterDelete = await request(app)
        .get('/api/projects?status=active')
        .set('Authorization', `Bearer ${member.token}`);
      expect(memberAfterDelete.body.data).toHaveLength(0);
    });
  });

  describe('task cache invalidation on file upload/delete and addComment (no false 409)', () => {
    it('invalidates task list cache after file attach/remove so expectedVersion updates cleanly', async () => {
      const owner = await registerUser('TaskOwner', 'p1-task@example.com');
      const project = await request(app)
        .post('/api/projects')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'Task Board' });
      const projectId = project.body.data._id as string;

      const createdTask = await request(app)
        .post(`/api/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ title: 'Attachment sync task', description: 'Keep full description' });
      const taskId = createdTask.body.data._id as string;
      expect(createdTask.body.data.version).toBe(0);

      // Prime task list cache (version: 0)
      const listBefore = await request(app)
        .get(`/api/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(listBefore.status).toBe(200);
      expect(listBefore.body.data[0].version).toBe(0);
      expect(listBefore.body.data[0].description).toBe('Keep full description');

      // Attach file -> increments version to 1 & must invalidate task cache
      const uploadRes = await request(app)
        .post(`/api/projects/${projectId}/files`)
        .set('Authorization', `Bearer ${owner.token}`)
        .field('taskId', taskId)
        .attach('file', Buffer.from('hello'), { filename: 'spec.txt', contentType: 'text/plain' });
      expect(uploadRes.status).toBe(201);
      const fileId = uploadRes.body.data._id as string;

      const listAfterUpload = await request(app)
        .get(`/api/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(listAfterUpload.body.data[0].version).toBe(1);
      expect(listAfterUpload.body.data[0].attachments).toHaveLength(1);

      // Update task using version from task list -> must succeed (200), not 409
      const patchAfterUpload = await request(app)
        .patch(`/api/projects/${projectId}/tasks/${taskId}`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ status: 'in_progress', expectedVersion: listAfterUpload.body.data[0].version });
      expect(patchAfterUpload.status).toBe(200);
      expect(patchAfterUpload.body.data.version).toBe(2);

      // Re-prime cache before deleting file
      await request(app)
        .get(`/api/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${owner.token}`);

      const deleteFileRes = await request(app)
        .delete(`/api/projects/${projectId}/files/${fileId}`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(deleteFileRes.status).toBe(204);

      const listAfterDeleteFile = await request(app)
        .get(`/api/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(listAfterDeleteFile.body.data[0].version).toBe(3);
      expect(listAfterDeleteFile.body.data[0].attachments).toHaveLength(0);

      const patchAfterDeleteFile = await request(app)
        .patch(`/api/projects/${projectId}/tasks/${taskId}`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ status: 'completed', expectedVersion: listAfterDeleteFile.body.data[0].version });
      expect(patchAfterDeleteFile.status).toBe(200);
    });

    it('invalidates task cache on legacy taskController.addComment and omits legacy comments from listTasks payload', async () => {
      const owner = await registerUser('CommentOwner', 'p1-comment@example.com');
      const project = await request(app)
        .post('/api/projects')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'Comment Board' });
      const projectId = project.body.data._id as string;

      const createdTask = await request(app)
        .post(`/api/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ title: 'Legacy comment cache test' });
      const taskId = createdTask.body.data._id as string;

      // Prime listTasks cache
      const before = await listTasks({ projectId, sort: '-updatedAt', page: 1, limit: 25 });
      expect((before.items[0] as { version: number }).version).toBe(0);
      expect((before.items[0] as { comments?: unknown }).comments).toBeUndefined();

      // Call legacy addComment controller directly
      const json = jest.fn();
      const status = jest.fn((_code: number) => ({ json }));
      await new Promise<void>((resolve, reject) => {
        const res = {
          status(code: number) {
            status(code);
            return this;
          },
          json(body: unknown) {
            json(body);
            resolve();
            return this;
          },
        } as any;
        addTaskLegacyComment(
          {
            user: { id: owner.id, email: 'p1-comment@example.com' },
            projectId,
            params: { taskId },
            body: { text: 'Direct controller comment' },
          } as any,
          res,
          (err?: unknown) => {
            if (err) reject(err);
            else resolve();
          },
        );
      });

      const after = await listTasks({ projectId, sort: '-updatedAt', page: 1, limit: 25 });
      expect((after.items[0] as { version: number }).version).toBe(1);
      expect((after.items[0] as { comments?: unknown }).comments).toBeUndefined();

      // Detail endpoint still returns full task object
      const detail = await request(app)
        .get(`/api/projects/${projectId}/tasks/${taskId}`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(detail.status).toBe(200);
      expect(detail.body.data.comments).toHaveLength(1);
    });
  });

  describe('regex escaping, notification queries, and indexes', () => {
    it('escapes regex metacharacters safely in project, task, and workspace searches', async () => {
      const owner = await registerUser('RegexUser', 'p1-regex@example.com');
      const project = await request(app)
        .post('/api/projects')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'Project [v1.0] (core)*' });
      const projectId = project.body.data._id as string;

      await request(app)
        .post(`/api/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ title: 'Fix [urgent]+ bug (prod)?' });

      const projSearch = await request(app)
        .get(`/api/projects?search=${encodeURIComponent('[v1.0]')}`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(projSearch.status).toBe(200);
      expect(projSearch.body.data).toHaveLength(1);

      const taskSearch = await request(app)
        .get(`/api/projects/${projectId}/tasks?search=${encodeURIComponent('[urgent]+')}`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(taskSearch.status).toBe(200);
      expect(taskSearch.body.data).toHaveLength(1);

      const globalSearch = await request(app)
        .get(`/api/search?q=${encodeURIComponent('(prod)?')}`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(globalSearch.status).toBe(200);
      expect(globalSearch.body.data.tasks).toHaveLength(1);
    });

    it('returns accurate items and unread counts from parallelized notifications route and exposes Task/Activity indexes', async () => {
      const user = await registerUser('NotifUser', 'p1-notif@example.com');
      await Notification.create([
        { user: user.id, kind: 'task.assigned', message: 'Unread 1', read: false },
        { user: user.id, kind: 'task.assigned', message: 'Unread 2', read: false },
        { user: user.id, kind: 'task.assigned', message: 'Read 1', read: true },
      ]);

      const res = await request(app)
        .get('/api/notifications?limit=10')
        .set('Authorization', `Bearer ${user.token}`);
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(3);
      expect(res.body.meta.unread).toBe(2);

      const taskIndexes = Task.schema.indexes().map(([fields]) => fields);
      expect(taskIndexes).toContainEqual({ project: 1, sprintId: 1, updatedAt: -1 });
      expect(taskIndexes).toContainEqual({ project: 1, assignees: 1, updatedAt: -1 });

      const activityIndexes = Activity.schema.indexes().map(([fields]) => fields);
      expect(activityIndexes).toContainEqual({ project: 1, _id: -1 });
    });
  });
});
