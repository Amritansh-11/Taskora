import './setup';
import request from 'supertest';
import { Types } from 'mongoose';
import { TokenVerifier } from 'livekit-server-sdk';

const TEST_LIVEKIT_URL = 'wss://test-taskora.livekit.cloud';
const TEST_LIVEKIT_API_KEY = 'devkey_test_123456';
const TEST_LIVEKIT_API_SECRET = 'secret_test_value_should_never_leak_0123456789';

// Set synthetic LiveKit vars before importing app/env so dotenv never injects real secrets in tests.
process.env.LIVEKIT_URL = TEST_LIVEKIT_URL;
process.env.LIVEKIT_API_KEY = TEST_LIVEKIT_API_KEY;
process.env.LIVEKIT_API_SECRET = TEST_LIVEKIT_API_SECRET;

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createApp } = require('../src/app') as typeof import('../src/app');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { env } = require('../src/config/env') as typeof import('../src/config/env');

const app = createApp();

async function setupProjectAndTask() {
  const ownerRes = await request(app).post('/api/auth/register').send({
    name: 'Alice Owner',
    email: 'alice-call@example.com',
    password: 'Password1',
  });
  const ownerToken = ownerRes.body.data.accessToken as string;
  const ownerId = (ownerRes.body.data.user.id || ownerRes.body.data.user._id) as string;

  const outsiderRes = await request(app).post('/api/auth/register').send({
    name: 'Bob Outsider',
    email: 'bob-call@example.com',
    password: 'Password1',
  });
  const outsiderToken = outsiderRes.body.data.accessToken as string;

  const projRes = await request(app)
    .post('/api/projects')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ name: 'Call Project' });
  const projectId = (projRes.body.data._id || projRes.body.data.id) as string;

  const taskRes = await request(app)
    .post(`/api/projects/${projectId}/tasks`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ title: 'Design review call' });
  const taskId = (taskRes.body.data._id || taskRes.body.data.id) as string;

  return { ownerToken, ownerId, outsiderToken, projectId, taskId };
}

describe('POST /api/tasks/:taskId/call/token', () => {
  it('returns 401 when unauthenticated', async () => {
    const fakeTaskId = new Types.ObjectId().toString();
    const res = await request(app).post(`/api/tasks/${fakeTaskId}/call/token`);
    expect(res.status).toBe(401);
  });

  it('returns 404 when task does not exist', async () => {
    const { ownerToken } = await setupProjectAndTask();
    const missingTaskId = new Types.ObjectId().toString();

    const res = await request(app)
      .post(`/api/tasks/${missingTaskId}/call/token`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(res.status).toBe(404);
  });

  it('returns 403 when user is not a member of the task project', async () => {
    const { outsiderToken, taskId } = await setupProjectAndTask();

    const res = await request(app)
      .post(`/api/tasks/${taskId}/call/token`)
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(res.status).toBe(403);
  });

  it('returns 503 with clear message when LiveKit config is missing', async () => {
    const { ownerToken, taskId } = await setupProjectAndTask();

    const mutableEnv = env as {
      LIVEKIT_URL?: string;
      LIVEKIT_API_KEY?: string;
      LIVEKIT_API_SECRET?: string;
    };
    const prev = {
      url: mutableEnv.LIVEKIT_URL,
      key: mutableEnv.LIVEKIT_API_KEY,
      secret: mutableEnv.LIVEKIT_API_SECRET,
    };

    try {
      mutableEnv.LIVEKIT_URL = undefined;
      mutableEnv.LIVEKIT_API_KEY = undefined;
      mutableEnv.LIVEKIT_API_SECRET = undefined;

      const res = await request(app)
        .post(`/api/tasks/${taskId}/call/token`)
        .set('Authorization', `Bearer ${ownerToken}`);

      expect(res.status).toBe(503);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('CALLS_NOT_CONFIGURED');
      expect(res.body.error.message).toMatch(/not configured/i);
    } finally {
      mutableEnv.LIVEKIT_URL = prev.url;
      mutableEnv.LIVEKIT_API_KEY = prev.key;
      mutableEnv.LIVEKIT_API_SECRET = prev.secret;
    }
  });

  it('returns 200 with { token, url } scoped to task room and never exposes secret', async () => {
    const { ownerToken, ownerId, taskId } = await setupProjectAndTask();

    const res = await request(app)
      .post(`/api/tasks/${taskId}/call/token`)
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.url).toBe(TEST_LIVEKIT_URL);
    expect(typeof res.body.data.token).toBe('string');
    expect(JSON.stringify(res.body)).not.toContain(TEST_LIVEKIT_API_SECRET);

    const verifier = new TokenVerifier(TEST_LIVEKIT_API_KEY, TEST_LIVEKIT_API_SECRET);
    const claims = await verifier.verify(res.body.data.token);
    expect(claims.sub).toBe(ownerId);
    expect(claims.name).toBe('Alice Owner');
    expect(claims.video).toMatchObject({
      roomJoin: true,
      room: `task-${taskId}`,
      canPublish: true,
      canSubscribe: true,
    });
    const startSec = claims.nbf ?? claims.iat;
    expect(claims.exp && startSec ? claims.exp - startSec : 0).toBe(3600);
  });
});
