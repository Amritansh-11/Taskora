import './setup';
import request from 'supertest';
import { createApp } from '../src/app';

const app = createApp();

describe('GET /api/search', () => {
  it('requires authentication (401)', async () => {
    await request(app).get('/api/search?q=test').expect(401);
  });

  it('rejects queries longer than 100 characters (422)', async () => {
    const u = await request(app).post('/api/auth/register').send({
      name: 'Alice Search',
      email: 'alice-search@example.com',
      password: 'Password1',
    });
    const token = u.body.data.accessToken as string;

    await request(app)
      .get(`/api/search?q=${'a'.repeat(101)}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(422);
  });

  it('scopes projects (max 5) and tasks (max 10) to member projects and escapes regex chars', async () => {
    const u1 = await request(app).post('/api/auth/register').send({
      name: 'Alice Search',
      email: 'alice-s2@example.com',
      password: 'Password1',
    });
    const token1 = u1.body.data.accessToken as string;

    const u2 = await request(app).post('/api/auth/register').send({
      name: 'Bob Private',
      email: 'bob-s2@example.com',
      password: 'Password1',
    });
    const token2 = u2.body.data.accessToken as string;

    // Bob creates a private project & task that Alice must never see
    const bobProj = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${token2}`)
      .send({ name: 'SecretAlpha Project' })
      .expect(201);
    const bobProjId = (bobProj.body.data._id || bobProj.body.data.id) as string;
    await request(app)
      .post(`/api/projects/${bobProjId}/tasks`)
      .set('Authorization', `Bearer ${token2}`)
      .send({ title: 'SecretAlpha Task' })
      .expect(201);

    // Alice creates 7 matching projects and 12 matching tasks in the first project
    let firstProjId = '';
    for (let i = 1; i <= 7; i += 1) {
      const p = await request(app)
        .post('/api/projects')
        .set('Authorization', `Bearer ${token1}`)
        .send({ name: `Alpha [v1] Project ${i}` })
        .expect(201);
      if (i === 1) firstProjId = (p.body.data._id || p.body.data.id) as string;
    }

    for (let i = 1; i <= 12; i += 1) {
      await request(app)
        .post(`/api/projects/${firstProjId}/tasks`)
        .set('Authorization', `Bearer ${token1}`)
        .send({ title: `Alpha [v1] Task ${i}` })
        .expect(201);
    }

    // Query with regex metacharacters '[v1]' must safely match Alice's items and exclude Bob's
    const res = await request(app)
      .get(`/api/search?q=${encodeURIComponent('[v1]')}`)
      .set('Authorization', `Bearer ${token1}`);
    expect(res.status).toBe(200);
    expect(res.body.data.projects).toHaveLength(5);
    expect(res.body.data.tasks).toHaveLength(10);

    const alphaSearch = await request(app)
      .get('/api/search?q=SecretAlpha')
      .set('Authorization', `Bearer ${token1}`);
    expect(alphaSearch.status).toBe(200);
    expect(alphaSearch.body.data.projects).toHaveLength(0);
    expect(alphaSearch.body.data.tasks).toHaveLength(0);
  });
});
