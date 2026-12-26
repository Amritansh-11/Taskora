import './setup';
import request from 'supertest';
import { Types } from 'mongoose';
import { TokenVerifier } from 'livekit-server-sdk';
import { Notification } from '../src/models/Notification';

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
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { registerCallPresenceHandlers, cleanupSocketCallPresence } = require('../src/sockets/callPresence') as typeof import('../src/sockets/callPresence');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const emitModule = require('../src/sockets/emit') as typeof import('../src/sockets/emit');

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

function createMockSocket(id: string, userId: string) {
  const handlers: Record<string, (...args: any[]) => any> = {};
  return {
    id,
    data: { userId },
    on(event: string, fn: (...args: any[]) => any) {
      handlers[event] = fn;
      return this;
    },
    emit: jest.fn(),
    async trigger(event: string, ...args: any[]) {
      return handlers[event]?.(...args);
    },
  };
}

describe('Call started notifications via Socket.IO presence', () => {
  it('notifies other project members once on 0->1 join, skips starter and non-members, and throttles 5 min', async () => {
    const ownerRes = await request(app).post('/api/auth/register').send({
      name: 'Alice Owner',
      email: 'alice-notify@example.com',
      password: 'Password1',
    });
    const ownerToken = ownerRes.body.data.accessToken as string;
    const ownerId = (ownerRes.body.data.user.id || ownerRes.body.data.user._id) as string;

    const memberRes = await request(app).post('/api/auth/register').send({
      name: 'Carol Member',
      email: 'carol-notify@example.com',
      password: 'Password1',
    });
    const memberToken = memberRes.body.data.accessToken as string;
    const memberId = (memberRes.body.data.user.id || memberRes.body.data.user._id) as string;

    const outsiderRes = await request(app).post('/api/auth/register').send({
      name: 'Eve Outsider',
      email: 'eve-notify@example.com',
      password: 'Password1',
    });
    const outsiderId = (outsiderRes.body.data.user.id || outsiderRes.body.data.user._id) as string;

    const projRes = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Call Notify Project' });
    const projectId = (projRes.body.data._id || projRes.body.data.id) as string;

    // Add Carol as member via invitation flow
    const sendSpy = jest.spyOn(require('../src/services/email'), 'getEmail').mockReturnValue({
      name: 'mock',
      send: jest.fn().mockResolvedValue(undefined),
    });
    let inviteUrl = '';
    sendSpy.mockReturnValueOnce({
      name: 'mock',
      send: jest.fn(async ({ html }: { html: string }) => {
        inviteUrl = html;
      }),
    });

    await request(app)
      .post(`/api/projects/${projectId}/invites`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: 'carol-notify@example.com', role: 'member' })
      .expect(201);

    const tokenMatch = inviteUrl.match(/token=([^"&]+)/);
    await request(app)
      .post('/api/projects/accept-invite')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ token: decodeURIComponent(tokenMatch![1]) })
      .expect(200);
    sendSpy.mockRestore();

    const taskRes = await request(app)
      .post(`/api/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Sprint sync call' })
      .expect(201);
    const taskId = (taskRes.body.data._id || taskRes.body.data.id) as string;

    const emitToRoomMock = jest.fn();
    const mockIo = { to: jest.fn(() => ({ emit: emitToRoomMock })) } as any;
    const emitToUserSpy = jest.spyOn(emitModule, 'emitToUser').mockImplementation(() => undefined);

    try {
      // Non-member cannot join call presence or trigger notifications
      const outsiderSock = createMockSocket('sock-outsider', outsiderId);
      registerCallPresenceHandlers(mockIo, outsiderSock as any);
      const outsiderAck = jest.fn();
      await outsiderSock.trigger('call:join', { taskId }, outsiderAck);
      expect(outsiderAck).toHaveBeenCalledWith(false);
      expect(await Notification.countDocuments({ task: taskId })).toBe(0);

      // Starter (owner) joins first (0 -> 1): Carol notified, Alice & Eve not notified
      const ownerSock = createMockSocket('sock-owner', ownerId);
      registerCallPresenceHandlers(mockIo, ownerSock as any);
      const ownerAck = jest.fn();
      await ownerSock.trigger('call:join', { taskId }, ownerAck);
      expect(ownerAck).toHaveBeenCalledWith(true);

      const starterNotifs = await Notification.find({ user: ownerId, kind: 'call_started' });
      const memberNotifs = await Notification.find({ user: memberId, kind: 'call_started' });
      const outsiderNotifs = await Notification.find({ user: outsiderId, kind: 'call_started' });
      expect(starterNotifs).toHaveLength(0);
      expect(outsiderNotifs).toHaveLength(0);
      expect(memberNotifs).toHaveLength(1);
      expect(memberNotifs[0]!.message).toBe('Alice Owner started a video call on Sprint sync call');
      expect(String(memberNotifs[0]!.project)).toBe(projectId);
      expect(String(memberNotifs[0]!.task)).toBe(taskId);
      expect(emitToUserSpy).toHaveBeenCalledWith(
        memberId,
        'notification',
        expect.objectContaining({
          kind: 'call_started',
          message: 'Alice Owner started a video call on Sprint sync call',
        }),
      );
      expect(emitToUserSpy).not.toHaveBeenCalledWith(ownerId, 'notification', expect.anything());

      // Second member (Carol) joins running call -> no new notification
      emitToUserSpy.mockClear();
      const memberSock = createMockSocket('sock-member', memberId);
      registerCallPresenceHandlers(mockIo, memberSock as any);
      const memberAck = jest.fn();
      await memberSock.trigger('call:join', { taskId }, memberAck);
      expect(memberAck).toHaveBeenCalledWith(true);
      expect(await Notification.countDocuments({ task: taskId, kind: 'call_started' })).toBe(1);
      expect(emitToUserSpy).not.toHaveBeenCalled();

      // Everyone leaves, then owner restarts within 5 minutes -> throttled (no new notification)
      cleanupSocketCallPresence(mockIo, ownerSock as any);
      cleanupSocketCallPresence(mockIo, memberSock as any);

      const ownerSock2 = createMockSocket('sock-owner-2', ownerId);
      registerCallPresenceHandlers(mockIo, ownerSock2 as any);
      await ownerSock2.trigger('call:join', { taskId }, jest.fn());
      expect(await Notification.countDocuments({ task: taskId, kind: 'call_started' })).toBe(1);
      expect(emitToUserSpy).not.toHaveBeenCalled();

      // Advance time past 5 minutes -> new call start sends a fresh notification
      cleanupSocketCallPresence(mockIo, ownerSock2 as any);
      const futureSpy = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 5 * 60 * 1000 + 1000);
      try {
        const ownerSock3 = createMockSocket('sock-owner-3', ownerId);
        registerCallPresenceHandlers(mockIo, ownerSock3 as any);
        await ownerSock3.trigger('call:join', { taskId }, jest.fn());
        expect(await Notification.countDocuments({ task: taskId, kind: 'call_started' })).toBe(2);
        expect(emitToUserSpy).toHaveBeenCalledTimes(1);
        cleanupSocketCallPresence(mockIo, ownerSock3 as any);
      } finally {
        futureSpy.mockRestore();
      }
    } finally {
      emitToUserSpy.mockRestore();
    }
  });
});
