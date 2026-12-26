import './setup';
import request from 'supertest';
import { createApp } from '../src/app';

const app = createApp();

describe('Sprints, Due Dates & Calendar filtering', () => {
  it('creates and lists sprints with RBAC enforcement and filters tasks by dueFrom/dueTo/sprintId', async () => {
    const adminRes = await request(app).post('/api/auth/register').send({
      name: 'Alice Admin',
      email: 'alice-sp@example.com',
      password: 'Password1',
    });
    const adminToken = adminRes.body.data.accessToken as string;

    const viewerRes = await request(app).post('/api/auth/register').send({
      name: 'Vera Viewer',
      email: 'vera-sp@example.com',
      password: 'Password1',
    });
    const viewerToken = viewerRes.body.data.accessToken as string;

    const projRes = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Sprint Calendar Project' });
    const projectId = (projRes.body.data._id || projRes.body.data.id) as string;

    const otherProjRes = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Other Project' });
    const otherProjId = (otherProjRes.body.data._id || otherProjRes.body.data.id) as string;

    // Invite Vera as viewer
    let html = '';
    const spy = jest.spyOn(require('../src/services/email'), 'getEmail').mockReturnValue({
      name: 'mock',
      send: jest.fn(async (p: { html: string }) => {
        html = p.html;
      }),
    });
    await request(app)
      .post(`/api/projects/${projectId}/invites`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ email: 'vera-sp@example.com', role: 'viewer' })
      .expect(201);
    spy.mockRestore();

    const invToken = decodeURIComponent(html.match(/token=([^"&]+)/)![1]!);
    await request(app)
      .post('/api/projects/accept-invite')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ token: invToken })
      .expect(200);

    // Viewer cannot create sprint (403)
    await request(app)
      .post(`/api/projects/${projectId}/sprints`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({
        name: 'Viewer Sprint',
        startDate: '2026-12-01T00:00:00.000Z',
        endDate: '2026-12-14T00:00:00.000Z',
      })
      .expect(403);

    // Invalid date order rejected
    await request(app)
      .post(`/api/projects/${projectId}/sprints`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Bad Dates',
        startDate: '2026-12-20T00:00:00.000Z',
        endDate: '2026-12-10T00:00:00.000Z',
      })
      .expect(422);

    // Admin creates sprint
    const sprintRes = await request(app)
      .post(`/api/projects/${projectId}/sprints`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Sprint 1',
        startDate: '2026-12-01T00:00:00.000Z',
        endDate: '2026-12-14T23:59:59.000Z',
        status: 'active',
      });
    expect(sprintRes.status).toBe(201);
    const sprintId = (sprintRes.body.data._id || sprintRes.body.data.id) as string;

    // Sprint in other project cannot be assigned to task here
    const foreignSprint = await request(app)
      .post(`/api/projects/${otherProjId}/sprints`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Other Sprint',
        startDate: '2026-12-01T00:00:00.000Z',
        endDate: '2026-12-14T00:00:00.000Z',
      })
      .expect(201);
    const foreignSprintId = (foreignSprint.body.data._id || foreignSprint.body.data.id) as string;

    await request(app)
      .post(`/api/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Cross-project sprint task', sprintId: foreignSprintId })
      .expect(400);

    // Create tasks across dates & sprint
    const t1 = await request(app)
      .post(`/api/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Dec 10 task',
        dueDate: '2026-12-10T12:00:00.000Z',
        sprintId,
      })
      .expect(201);
    expect(String(t1.body.data.sprintId)).toBe(sprintId);

    await request(app)
      .post(`/api/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Jan 15 task',
        dueDate: '2027-01-15T12:00:00.000Z',
      })
      .expect(201);

    // Update t1 clearing dueDate while preserving expectedVersion
    const t1Id = (t1.body.data._id || t1.body.data.id) as string;
    const upd = await request(app)
      .patch(`/api/projects/${projectId}/tasks/${t1Id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ dueDate: '2026-12-12T12:00:00.000Z', expectedVersion: t1.body.data.version });
    expect(upd.status).toBe(200);
    expect(upd.body.data.version).toBe(1);

    // Calendar date range filter
    const decTasks = await request(app)
      .get(
        `/api/projects/${projectId}/tasks?dueFrom=2026-12-01T00:00:00.000Z&dueTo=2026-12-31T23:59:59.999Z`,
      )
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(decTasks.status).toBe(200);
    expect(decTasks.body.data).toHaveLength(1);
    expect(decTasks.body.data[0].title).toBe('Dec 10 task');

    // Sprint filter
    const sprintTasks = await request(app)
      .get(`/api/projects/${projectId}/tasks?sprintId=${sprintId}`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(sprintTasks.status).toBe(200);
    expect(sprintTasks.body.data).toHaveLength(1);

    // List sprints as viewer
    const sprintsList = await request(app)
      .get(`/api/projects/${projectId}/sprints`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(sprintsList.status).toBe(200);
    expect(sprintsList.body.data).toHaveLength(1);
  });
});
