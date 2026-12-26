import { Types } from 'mongoose';
import type { Server, Socket } from 'socket.io';
import { Project, type ProjectRole } from '../models/Project';
import { User } from '../models/User';
import { logger } from '../config/logger';
import {
  applyWhiteboardUpdate,
  flushWhiteboardSave,
  loadWhiteboardScene,
} from '../services/whiteboardService';

export interface WhiteboardParticipant {
  userId: string;
  name: string;
  role: ProjectRole;
  color: string;
}

interface InternalParticipant extends WhiteboardParticipant {
  socketId: string;
}

interface RateWindow {
  windowStart: number;
  count: number;
}

const UPDATE_RATE_LIMIT_MAX = 40;
const UPDATE_RATE_WINDOW_MS = 1000;
const POINTER_RATE_LIMIT_MAX = 40;
const POINTER_RATE_WINDOW_MS = 1000;

const COLLABORATOR_COLORS = [
  '#111111',
  '#2563eb',
  '#059669',
  '#d97706',
  '#dc2626',
  '#7c3aed',
  '#0891b2',
  '#db2777',
];

function colorForUser(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i += 1) {
    hash = (hash * 31 + userId.charCodeAt(i)) >>> 0;
  }
  return COLLABORATOR_COLORS[hash % COLLABORATOR_COLORS.length]!;
}

// projectId -> Map<socketId, InternalParticipant>
const roomParticipants = new Map<string, Map<string, InternalParticipant>>();
// socketId -> Set<projectId>
const socketRooms = new Map<string, Set<string>>();

function checkRateLimit(
  buckets: Map<string, RateWindow>,
  socketId: string,
  max: number,
  windowMs: number,
): boolean {
  const now = Date.now();
  const entry = buckets.get(socketId);
  if (!entry || now - entry.windowStart >= windowMs) {
    buckets.set(socketId, { windowStart: now, count: 1 });
    return true;
  }
  if (entry.count >= max) {
    return false;
  }
  entry.count += 1;
  return true;
}

const updateRateBuckets = new Map<string, RateWindow>();
const pointerRateBuckets = new Map<string, RateWindow>();

function listUniqueUsers(projectId: string): WhiteboardParticipant[] {
  const bySocket = roomParticipants.get(projectId);
  if (!bySocket) return [];
  const unique = new Map<string, WhiteboardParticipant>();
  for (const p of bySocket.values()) {
    if (!unique.has(p.userId)) {
      unique.set(p.userId, { userId: p.userId, name: p.name, role: p.role, color: p.color });
    }
  }
  return Array.from(unique.values());
}

function userHasOtherSocket(projectId: string, userId: string): boolean {
  const bySocket = roomParticipants.get(projectId);
  if (!bySocket) return false;
  for (const p of bySocket.values()) {
    if (p.userId === userId) return true;
  }
  return false;
}

function leaveWhiteboardRoom(io: Server<any, any, any, any>, socket: Socket<any, any, any, any>, projectId: string) {
  const bySocket = roomParticipants.get(projectId);
  const participant = bySocket?.get(socket.id);
  if (!participant || !bySocket) return;

  bySocket.delete(socket.id);
  socket.leave(`whiteboard:${projectId}`);

  const tracked = socketRooms.get(socket.id);
  if (tracked) {
    tracked.delete(projectId);
    if (tracked.size === 0) socketRooms.delete(socket.id);
  }

  if (!userHasOtherSocket(projectId, participant.userId)) {
    io.to(`whiteboard:${projectId}`).emit('whiteboard:user_left', {
      projectId,
      userId: participant.userId,
    });
  }

  if (bySocket.size === 0) {
    roomParticipants.delete(projectId);
    void flushWhiteboardSave(projectId, true);
  }
}

export function registerWhiteboardHandlers(
  io: Server<any, any, any, any>,
  socket: Socket<any, any, any, any>,
) {
  const userId = socket.data.userId as string;

  socket.on(
    'whiteboard:join',
    async (
      payload: { projectId?: string } | undefined,
      ack?: (res: { ok: boolean; error?: string }) => void,
    ) => {
      try {
        const projectId = payload?.projectId;
        if (!projectId || typeof projectId !== 'string' || !Types.ObjectId.isValid(projectId)) {
          socket.emit('whiteboard:error', { code: 'BAD_REQUEST', message: 'Invalid project id' });
          return ack?.({ ok: false, error: 'Invalid project id' });
        }

        const project = await Project.findById(projectId).select('owner members').lean();
        if (!project) {
          socket.emit('whiteboard:error', { code: 'NOT_FOUND', message: 'Project not found' });
          return ack?.({ ok: false, error: 'Project not found' });
        }

        let role: ProjectRole | null = null;
        if (String(project.owner) === userId) {
          role = 'admin';
        } else {
          const member = project.members.find((m) => String(m.user) === userId);
          role = member?.role ?? null;
        }

        if (!role) {
          socket.emit('whiteboard:error', {
            code: 'FORBIDDEN',
            message: 'You are not a member of this project',
          });
          return ack?.({ ok: false, error: 'You are not a member of this project' });
        }

        const user = await User.findById(userId).select('name').lean();
        const participant: WhiteboardParticipant = {
          userId,
          name: user?.name || 'Teammate',
          role,
          color: colorForUser(userId),
        };

        const elements = await loadWhiteboardScene(projectId);

        let bySocket = roomParticipants.get(projectId);
        if (!bySocket) {
          bySocket = new Map();
          roomParticipants.set(projectId, bySocket);
        }

        const alreadyPresent = userHasOtherSocket(projectId, userId);
        bySocket.set(socket.id, { ...participant, socketId: socket.id });

        let tracked = socketRooms.get(socket.id);
        if (!tracked) {
          tracked = new Set();
          socketRooms.set(socket.id, tracked);
        }
        tracked.add(projectId);

        socket.join(`whiteboard:${projectId}`);
        socket.emit('whiteboard:init', {
          projectId,
          elements,
          users: listUniqueUsers(projectId),
          viewOnly: role === 'viewer',
        });

        if (!alreadyPresent) {
          socket.to(`whiteboard:${projectId}`).emit('whiteboard:user_joined', {
            projectId,
            user: participant,
          });
        }

        ack?.({ ok: true });
      } catch (err) {
        logger.error({ err }, 'whiteboard:join failed');
        socket.emit('whiteboard:error', { code: 'INTERNAL_ERROR', message: 'Failed to join whiteboard' });
        ack?.({ ok: false, error: 'Failed to join whiteboard' });
      }
    },
  );

  socket.on(
    'whiteboard:update',
    async (
      payload: { projectId?: string; elements?: unknown } | undefined,
      ack?: (res: { ok: boolean; error?: string }) => void,
    ) => {
      try {
        const projectId = payload?.projectId;
        if (!projectId || typeof projectId !== 'string') {
          return ack?.({ ok: false, error: 'Invalid project id' });
        }

        const participant = roomParticipants.get(projectId)?.get(socket.id);
        if (!participant) {
          socket.emit('whiteboard:error', {
            code: 'FORBIDDEN',
            message: 'Join the whiteboard room before editing',
          });
          return ack?.({ ok: false, error: 'Not in whiteboard room' });
        }

        if (participant.role === 'viewer') {
          socket.emit('whiteboard:error', {
            code: 'FORBIDDEN',
            message: 'Viewers cannot modify the whiteboard',
          });
          return ack?.({ ok: false, error: 'Viewers cannot modify the whiteboard' });
        }

        if (!checkRateLimit(updateRateBuckets, socket.id, UPDATE_RATE_LIMIT_MAX, UPDATE_RATE_WINDOW_MS)) {
          socket.emit('whiteboard:error', {
            code: 'RATE_LIMITED',
            message: 'Too many whiteboard updates; please slow down',
          });
          return ack?.({ ok: false, error: 'Rate limited' });
        }

        const result = await applyWhiteboardUpdate(projectId, userId, payload?.elements);
        if (!result.ok) {
          socket.emit('whiteboard:error', { code: result.code, message: result.message });
          return ack?.({ ok: false, error: result.message });
        }

        if (result.accepted.length > 0) {
          socket.to(`whiteboard:${projectId}`).emit('whiteboard:update', {
            projectId,
            elements: result.accepted,
            userId,
          });
        }

        ack?.({ ok: true });
      } catch (err) {
        logger.error({ err }, 'whiteboard:update failed');
        socket.emit('whiteboard:error', { code: 'INTERNAL_ERROR', message: 'Whiteboard update failed' });
        ack?.({ ok: false, error: 'Whiteboard update failed' });
      }
    },
  );

  socket.on(
    'whiteboard:pointer',
    (payload: { projectId?: string; x?: unknown; y?: unknown; button?: unknown } | undefined) => {
      const projectId = payload?.projectId;
      if (!projectId || typeof projectId !== 'string') return;

      const participant = roomParticipants.get(projectId)?.get(socket.id);
      if (!participant) return;

      if (
        typeof payload?.x !== 'number' ||
        !Number.isFinite(payload.x) ||
        typeof payload?.y !== 'number' ||
        !Number.isFinite(payload.y)
      ) {
        return;
      }

      if (!checkRateLimit(pointerRateBuckets, socket.id, POINTER_RATE_LIMIT_MAX, POINTER_RATE_WINDOW_MS)) {
        return;
      }

      const button = payload.button === 'down' || payload.button === 'up' ? payload.button : 'up';

      socket.to(`whiteboard:${projectId}`).emit('whiteboard:pointer', {
        projectId,
        userId: participant.userId,
        name: participant.name,
        color: participant.color,
        x: payload.x,
        y: payload.y,
        button,
      });
    },
  );

  socket.on('whiteboard:leave', (payload: { projectId?: string } | undefined) => {
    const projectId = payload?.projectId;
    if (!projectId || typeof projectId !== 'string') return;
    leaveWhiteboardRoom(io, socket, projectId);
  });
}

export function cleanupWhiteboardSocket(
  io: Server<any, any, any, any>,
  socket: Socket<any, any, any, any>,
) {
  updateRateBuckets.delete(socket.id);
  pointerRateBuckets.delete(socket.id);

  const tracked = socketRooms.get(socket.id);
  if (!tracked) return;

  for (const projectId of Array.from(tracked)) {
    leaveWhiteboardRoom(io, socket, projectId);
  }
}
