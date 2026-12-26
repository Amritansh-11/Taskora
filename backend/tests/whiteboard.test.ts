import './setup';
import request from 'supertest';
import { createApp } from '../src/app';
import { Whiteboard } from '../src/models/Whiteboard';
import {
  applyWhiteboardUpdate,
  loadWhiteboardScene,
  resetWhiteboardCacheForTests,
  saveWhiteboardSceneNow,
} from '../src/services/whiteboardService';
import {
  cleanupWhiteboardSocket,
  registerWhiteboardHandlers,
} from '../src/sockets/whiteboard';

const app = createApp();

function createMockSocket(id: string, userId: string) {
  const handlers: Record<string, (...args: any[]) => any> = {};
  const joinedRooms = new Set<string>();
  return {
    id,
    data: { userId },
    rooms: joinedRooms,
    on(event: string, fn: (...args: any[]) => any) {
      handlers[event] = fn;
      return this;
    },
    join(room: string) {
      joinedRooms.add(room);
    },
    leave(room: string) {
      joinedRooms.delete(room);
    },
    emit: jest.fn(),
    to: jest.fn(() => ({ emit: jest.fn() })),
    async trigger(event: string, ...args: any[]) {
      return handlers[event]?.(...args);
    },
  };
}

async function createUsersAndProject() {
  const ownerRes = await request(app).post('/api/auth/register').send({
    name: 'Alice Owner',
    email: 'alice-wb@example.com',
    password: 'Password1',
  });
  const ownerToken = ownerRes.body.data.accessToken as string;
  const ownerId = (ownerRes.body.data.user.id || ownerRes.body.data.user._id) as string;

  const viewerRes = await request(app).post('/api/auth/register').send({
    name: 'Vera Viewer',
    email: 'vera-wb@example.com',
    password: 'Password1',
  });
  const viewerToken = viewerRes.body.data.accessToken as string;
  const viewerId = (viewerRes.body.data.user.id || viewerRes.body.data.user._id) as string;

  const outsiderRes = await request(app).post('/api/auth/register').send({
    name: 'Oscar Outsider',
    email: 'oscar-wb@example.com',
    password: 'Password1',
  });
  const outsiderId = (outsiderRes.body.data.user.id || outsiderRes.body.data.user._id) as string;

  const projRes = await request(app)
    .post('/api/projects')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ name: 'Whiteboard Project' });
  const projectId = (projRes.body.data._id || projRes.body.data.id) as string;

  // Invite Vera as viewer
  let inviteHtml = '';
  const getEmailSpy = jest.spyOn(require('../src/services/email'), 'getEmail').mockReturnValue({
    name: 'mock',
    send: jest.fn(async ({ html }: { html: string }) => {
      inviteHtml = html;
    }),
  });
  await request(app)
    .post(`/api/projects/${projectId}/invites`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ email: 'vera-wb@example.com', role: 'viewer' })
    .expect(201);
  getEmailSpy.mockRestore();

  const tokenMatch = inviteHtml.match(/token=([^"&]+)/);
  await request(app)
    .post('/api/projects/accept-invite')
    .set('Authorization', `Bearer ${viewerToken}`)
    .send({ token: decodeURIComponent(tokenMatch![1]) })
    .expect(200);

  return { ownerId, viewerId, outsiderId, projectId };
}

describe('Whiteboard service & Socket.IO handlers', () => {
  beforeEach(() => {
    resetWhiteboardCacheForTests();
  });

  afterEach(() => {
    resetWhiteboardCacheForTests();
  });

  it('enforces project membership on whiteboard:join and view-only for viewers', async () => {
    const { ownerId, viewerId, outsiderId, projectId } = await createUsersAndProject();
    const roomEmit = jest.fn();
    const mockIo = { to: jest.fn(() => ({ emit: roomEmit })) } as any;

    const outsiderSock = createMockSocket('s-outsider', outsiderId);
    registerWhiteboardHandlers(mockIo, outsiderSock as any);
    const outsiderAck = jest.fn();
    await outsiderSock.trigger('whiteboard:join', { projectId }, outsiderAck);
    expect(outsiderAck).toHaveBeenCalledWith({
      ok: false,
      error: 'You are not a member of this project',
    });
    expect(outsiderSock.emit).toHaveBeenCalledWith(
      'whiteboard:error',
      expect.objectContaining({ code: 'FORBIDDEN' }),
    );

    const ownerSock = createMockSocket('s-owner', ownerId);
    registerWhiteboardHandlers(mockIo, ownerSock as any);
    const ownerAck = jest.fn();
    await ownerSock.trigger('whiteboard:join', { projectId }, ownerAck);
    expect(ownerAck).toHaveBeenCalledWith({ ok: true });
    expect(ownerSock.emit).toHaveBeenCalledWith(
      'whiteboard:init',
      expect.objectContaining({
        projectId,
        elements: [],
        viewOnly: false,
      }),
    );

    const viewerSock = createMockSocket('s-viewer', viewerId);
    registerWhiteboardHandlers(mockIo, viewerSock as any);
    const viewerAck = jest.fn();
    await viewerSock.trigger('whiteboard:join', { projectId }, viewerAck);
    expect(viewerAck).toHaveBeenCalledWith({ ok: true });
    expect(viewerSock.emit).toHaveBeenCalledWith(
      'whiteboard:init',
      expect.objectContaining({
        projectId,
        viewOnly: true,
      }),
    );

    // Viewer cannot submit edits
    const updateAck = jest.fn();
    await viewerSock.trigger(
      'whiteboard:update',
      {
        projectId,
        elements: [{ id: 'rect-1', type: 'rectangle', version: 1, versionNonce: 10 }],
      },
      updateAck,
    );
    expect(updateAck).toHaveBeenCalledWith({
      ok: false,
      error: 'Viewers cannot modify the whiteboard',
    });

    cleanupWhiteboardSocket(mockIo, ownerSock as any);
    cleanupWhiteboardSocket(mockIo, viewerSock as any);
  });

  it('rejects invalid payloads, image elements, >500 update elements, >5000 scene elements, and >2MB scenes', async () => {
    const { ownerId, projectId } = await createUsersAndProject();

    const notArray = await applyWhiteboardUpdate(projectId, ownerId, { bad: true });
    expect(notArray).toMatchObject({ ok: false, code: 'INVALID_PAYLOAD' });

    const badFields = await applyWhiteboardUpdate(projectId, ownerId, [
      { id: '', type: 'rectangle', version: 1, versionNonce: 1 },
    ]);
    expect(badFields).toMatchObject({ ok: false, code: 'INVALID_ELEMENT' });

    const imageEl = await applyWhiteboardUpdate(projectId, ownerId, [
      { id: 'img-1', type: 'image', version: 1, versionNonce: 1 },
    ]);
    expect(imageEl).toMatchObject({ ok: false, code: 'UNSUPPORTED_ELEMENT_TYPE' });

    const badType = await applyWhiteboardUpdate(projectId, ownerId, [
      { id: 'x-1', type: 'custom-script', version: 1, versionNonce: 1 },
    ]);
    expect(badType).toMatchObject({ ok: false, code: 'UNSUPPORTED_ELEMENT_TYPE' });

    const tooManyInUpdate = Array.from({ length: 501 }, (_, i) => ({
      id: `el-${i}`,
      type: 'rectangle',
      version: 1,
      versionNonce: i,
    }));
    const overUpdate = await applyWhiteboardUpdate(projectId, ownerId, tooManyInUpdate);
    expect(overUpdate).toMatchObject({ ok: false, code: 'UPDATE_TOO_LARGE' });

    // Fill up to 5000 elements cleanly in batches of 500, then fail on element 5001
    for (let batch = 0; batch < 10; batch += 1) {
      const chunk = Array.from({ length: 500 }, (_, j) => ({
        id: `batch-${batch}-${j}`,
        type: 'rectangle',
        version: 1,
        versionNonce: j,
      }));
      const res = await applyWhiteboardUpdate(projectId, ownerId, chunk);
      expect(res.ok).toBe(true);
    }
    const overSceneCount = await applyWhiteboardUpdate(projectId, ownerId, [
      { id: 'overflow-5001', type: 'rectangle', version: 1, versionNonce: 1 },
    ]);
    expect(overSceneCount).toMatchObject({ ok: false, code: 'SCENE_TOO_LARGE' });

    // Fresh scene: check >2MB scene size limit
    resetWhiteboardCacheForTests();
    const hugeText = 'x'.repeat(250_000);
    for (let i = 0; i < 8; i += 1) {
      const r = await applyWhiteboardUpdate(projectId, ownerId, [
        { id: `big-${i}`, type: 'text', version: 1, versionNonce: i, text: hugeText },
      ]);
      expect(r.ok).toBe(true);
    }
    const overBytes = await applyWhiteboardUpdate(projectId, ownerId, [
      { id: 'big-overflow', type: 'text', version: 1, versionNonce: 99, text: hugeText },
    ]);
    expect(overBytes).toMatchObject({ ok: false, code: 'SCENE_TOO_LARGE' });
  });

  it('merges by higher version and lower versionNonce tie-break, keeps recent deletes, purges >24h deletes, and persists to MongoDB', async () => {
    const { ownerId, projectId } = await createUsersAndProject();
    const now = Date.now();

    await applyWhiteboardUpdate(projectId, ownerId, [
      { id: 'box-1', type: 'rectangle', version: 2, versionNonce: 50, x: 10 },
      { id: 'del-recent', type: 'ellipse', version: 2, versionNonce: 10, isDeleted: true, updated: now - 60_000 },
      {
        id: 'del-old',
        type: 'ellipse',
        version: 2,
        versionNonce: 10,
        isDeleted: true,
        updated: now - 25 * 60 * 60 * 1000,
      },
    ]);

    // Lower version ignored
    const lowerRes = await applyWhiteboardUpdate(projectId, ownerId, [
      { id: 'box-1', type: 'rectangle', version: 1, versionNonce: 1, x: 999 },
    ]);
    expect(lowerRes).toEqual({ ok: true, accepted: [] });

    // Same version, higher versionNonce ignored
    const higherNonceRes = await applyWhiteboardUpdate(projectId, ownerId, [
      { id: 'box-1', type: 'rectangle', version: 2, versionNonce: 99, x: 888 },
    ]);
    expect(higherNonceRes).toEqual({ ok: true, accepted: [] });

    // Same version, lower versionNonce accepted
    const lowerNonceRes = await applyWhiteboardUpdate(projectId, ownerId, [
      { id: 'box-1', type: 'rectangle', version: 2, versionNonce: 20, x: 25 },
    ]);
    expect(lowerNonceRes.ok).toBe(true);
    if (lowerNonceRes.ok) {
      expect(lowerNonceRes.accepted).toHaveLength(1);
      expect(lowerNonceRes.accepted[0]!.x).toBe(25);
    }

    // Higher version accepted
    const higherVersionRes = await applyWhiteboardUpdate(projectId, ownerId, [
      { id: 'box-1', type: 'rectangle', version: 3, versionNonce: 500, x: 42 },
    ]);
    expect(higherVersionRes.ok).toBe(true);

    // Save to MongoDB at `now` -> recent delete kept, >24h delete purged
    await saveWhiteboardSceneNow(projectId, now);
    const savedDoc = await Whiteboard.findOne({ projectId }).lean();
    expect(savedDoc).toBeTruthy();
    const savedIds = savedDoc!.elements.map((e) => e.id);
    expect(savedIds).toContain('box-1');
    expect(savedIds).toContain('del-recent');
    expect(savedIds).not.toContain('del-old');

    // Clear memory cache and verify loadWhiteboardScene restores from MongoDB
    resetWhiteboardCacheForTests();
    const reloaded = await loadWhiteboardScene(projectId);
    const reloadedBox = reloaded.find((e) => e.id === 'box-1');
    expect(reloadedBox?.version).toBe(3);
    expect(reloadedBox?.x).toBe(42);
    expect(reloaded.some((e) => e.id === 'del-recent')).toBe(true);
    expect(reloaded.some((e) => e.id === 'del-old')).toBe(false);
  });
});
