import './setup';
import request from 'supertest';
import { createApp } from '../src/app';
import { Notification } from '../src/models/Notification';
import * as emitModule from '../src/sockets/emit';

const app = createApp();

async function setupProjectAndMembers() {
  const adminRes = await request(app).post('/api/auth/register').send({
    name: 'Alice Admin',
    email: 'alice@example.com',
    password: 'Password1',
  });
  const adminToken = adminRes.body.data.accessToken as string;
  const adminId = (adminRes.body.data.user.id || adminRes.body.data.user._id) as string;

  const memberRes = await request(app).post('/api/auth/register').send({
    name: 'Carol Member',
    email: 'carol.smith@example.com',
    password: 'Password1',
  });
  const memberToken = memberRes.body.data.accessToken as string;
  const memberId = (memberRes.body.data.user.id || memberRes.body.data.user._id) as string;

  const viewerRes = await request(app).post('/api/auth/register').send({
    name: 'Vera Viewer',
    email: 'vera@example.com',
    password: 'Password1',
  });
  const viewerToken = viewerRes.body.data.accessToken as string;

  const outsiderRes = await request(app).post('/api/auth/register').send({
    name: 'Oscar Outsider',
    email: 'oscar@example.com',
    password: 'Password1',
  });
  const outsiderToken = outsiderRes.body.data.accessToken as string;
  const outsiderId = (outsiderRes.body.data.user.id || outsiderRes.body.data.user._id) as string;

  const projRes = await request(app)
    .post('/api/projects')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Comments Project' });
  const projectId = (projRes.body.data._id || projRes.body.data.id) as string;

  // Invite Carol (member) and Vera (viewer)
  let capturedHtml = '';
  const emailSpy = jest.spyOn(require('../src/services/email'), 'getEmail').mockReturnValue({
    name: 'mock',
    send: jest.fn(async ({ html }: { html: string }) => {
      capturedHtml = html;
    }),
  });

  await request(app)
    .post(`/api/projects/${projectId}/invites`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ email: 'carol.smith@example.com', role: 'member' })
    .expect(201);
  const carolInviteToken = decodeURIComponent(capturedHtml.match(/token=([^"&]+)/)![1]!);

  await request(app)
    .post(`/api/projects/${projectId}/invites`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ email: 'vera@example.com', role: 'viewer' })
    .expect(201);
  const veraInviteToken = decodeURIComponent(capturedHtml.match(/token=([^"&]+)/)![1]!);
  emailSpy.mockRestore();

  await request(app)
    .post('/api/projects/accept-invite')
    .set('Authorization', `Bearer ${memberToken}`)
    .send({ token: carolInviteToken })
    .expect(200);
  await request(app)
    .post('/api/projects/accept-invite')
    .set('Authorization', `Bearer ${viewerToken}`)
    .send({ token: veraInviteToken })
    .expect(200);

  const taskRes = await request(app)
    .post(`/api/projects/${projectId}/tasks`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ title: 'Review comment design' })
    .expect(201);
  const taskId = (taskRes.body.data._id || taskRes.body.data.id) as string;

  return {
    adminToken,
    adminId,
    memberToken,
    memberId,
    viewerToken,
    outsiderToken,
    outsiderId,
    projectId,
    taskId,
  };
}

describe('Task Comments & @mentions API', () => {
  it('supports paginated CRUD, 1-level threading, and real-time room broadcasts', async () => {
    const { adminToken, memberToken, memberId, projectId, taskId } = await setupProjectAndMembers();
    const emitProjectSpy = jest.spyOn(emitModule, 'emitToProject').mockImplementation(() => undefined);

    try {
      const c1 = await request(app)
        .post(`/api/projects/${projectId}/tasks/${taskId}/comments`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ body: 'First parent comment' });
      expect(c1.status).toBe(201);
      expect(c1.body.data.body).toBe('First parent comment');
      expect(c1.body.data.parentId).toBeNull();

      expect(emitProjectSpy).toHaveBeenCalledWith(
        projectId,
        'comment:created',
        expect.objectContaining({ taskId }),
      );

      // Threaded reply (1 level deep)
      const r1 = await request(app)
        .post(`/api/projects/${projectId}/tasks/${taskId}/comments`)
        .set('Authorization', `Bearer ${memberToken}`)
        .send({ body: 'Reply from Carol', parentId: c1.body.data._id });
      expect(r1.status).toBe(201);
      expect(String(r1.body.data.parentId)).toBe(String(c1.body.data._id));

      // 2-level nested reply rejected
      const r2 = await request(app)
        .post(`/api/projects/${projectId}/tasks/${taskId}/comments`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ body: 'Too deep', parentId: r1.body.data._id });
      expect(r2.status).toBe(400);

      // Third comment for pagination check
      await request(app)
        .post(`/api/projects/${projectId}/tasks/${taskId}/comments`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ body: 'Third comment' })
        .expect(201);

      const page1 = await request(app)
        .get(`/api/projects/${projectId}/tasks/${taskId}/comments?page=1&limit=2`)
        .set('Authorization', `Bearer ${memberToken}`);
      expect(page1.status).toBe(200);
      expect(page1.body.data).toHaveLength(2);
      expect(page1.body.meta).toMatchObject({ page: 1, limit: 2, total: 3, totalPages: 2 });

      const page2 = await request(app)
        .get(`/api/projects/${projectId}/tasks/${taskId}/comments?page=2&limit=2`)
        .set('Authorization', `Bearer ${memberToken}`);
      expect(page2.status).toBe(200);
      expect(page2.body.data).toHaveLength(1);

      // Another member cannot delete admin's comment (not author and not admin)
      await request(app)
        .delete(`/api/projects/${projectId}/tasks/${taskId}/comments/${c1.body.data._id}`)
        .set('Authorization', `Bearer ${memberToken}`)
        .expect(403);

      // Author (Carol) can delete her own reply
      const delReply = await request(app)
        .delete(`/api/projects/${projectId}/tasks/${taskId}/comments/${r1.body.data._id}`)
        .set('Authorization', `Bearer ${memberToken}`);
      expect(delReply.status).toBe(200);
      expect(delReply.body.data.commentId).toBe(String(r1.body.data._id));

      expect(emitProjectSpy).toHaveBeenCalledWith(
        projectId,
        'comment:deleted',
        expect.objectContaining({
          taskId,
          commentId: String(r1.body.data._id),
        }),
      );

      // Admin can delete parent comment
      await request(app)
        .delete(`/api/projects/${projectId}/tasks/${taskId}/comments/${c1.body.data._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(memberId).toBeTruthy();
    } finally {
      emitProjectSpy.mockRestore();
    }
  });

  it('blocks viewers from posting (403) and blocks non-members (403)', async () => {
    const { adminToken, viewerToken, outsiderToken, projectId, taskId } = await setupProjectAndMembers();

    // Viewer can read comments
    await request(app)
      .get(`/api/projects/${projectId}/tasks/${taskId}/comments`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .expect(200);

    // Viewer cannot create comments
    await request(app)
      .post(`/api/projects/${projectId}/tasks/${taskId}/comments`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ body: 'Viewer comment' })
      .expect(403);

    // Non-member rejected on read and write
    await request(app)
      .get(`/api/projects/${projectId}/tasks/${taskId}/comments`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);

    await request(app)
      .post(`/api/projects/${projectId}/tasks/${taskId}/comments`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ body: 'Outsider comment' })
      .expect(403);

    expect(adminToken).toBeTruthy();
  });

  it('parses @mentions and creates notifications strictly for project members', async () => {
    const { adminToken, adminId, memberId, outsiderId, projectId, taskId } = await setupProjectAndMembers();
    const emitUserSpy = jest.spyOn(emitModule, 'emitToUser').mockImplementation(() => undefined);

    try {
      const res = await request(app)
        .post(`/api/projects/${projectId}/tasks/${taskId}/comments`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          body: 'Hey @carol.smith and @oscar and @alice please review',
          mentions: [outsiderId],
        });

      expect(res.status).toBe(201);
      const mentionIds = (res.body.data.mentions as { _id: string }[]).map((m) => String(m._id));
      expect(mentionIds).toContain(memberId);
      expect(mentionIds).not.toContain(outsiderId);

      // Carol notified; Alice (author) & Oscar (non-member) NOT notified
      const carolNotifs = await Notification.find({ user: memberId, kind: 'task.mentioned' });
      const outsiderNotifs = await Notification.find({ user: outsiderId, kind: 'task.mentioned' });
      const adminNotifs = await Notification.find({ user: adminId, kind: 'task.mentioned' });
      expect(carolNotifs).toHaveLength(1);
      expect(carolNotifs[0]!.message).toContain('Alice Admin mentioned you on "Review comment design"');
      expect(outsiderNotifs).toHaveLength(0);
      expect(adminNotifs).toHaveLength(0);

      expect(emitUserSpy).toHaveBeenCalledWith(
        memberId,
        'notification',
        expect.objectContaining({ kind: 'task.mentioned' }),
      );
      expect(emitUserSpy).not.toHaveBeenCalledWith(outsiderId, 'notification', expect.anything());
      expect(emitUserSpy).not.toHaveBeenCalledWith(adminId, 'notification', expect.anything());
    } finally {
      emitUserSpy.mockRestore();
    }
  });
});
