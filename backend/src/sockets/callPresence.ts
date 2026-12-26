import { Types } from 'mongoose';
import type { Server, Socket } from 'socket.io';
import { Project } from '../models/Project';
import { Task } from '../models/Task';
import { logger } from '../config/logger';

export interface CallPresencePayload {
  taskId: string;
  count: number;
  userIds: string[];
}

// taskId -> Map<userId, Set<socketId>>
const tasksInCall = new Map<string, Map<string, Set<string>>>();
// taskId -> projectId
const taskProjectMap = new Map<string, string>();
// socketId -> Set<taskId>
const socketTasks = new Map<string, Set<string>>();

function getSnapshotEntry(taskId: string): CallPresencePayload {
  const usersMap = tasksInCall.get(taskId);
  const userIds = usersMap ? Array.from(usersMap.keys()) : [];
  return { taskId, count: userIds.length, userIds };
}

function broadcastTaskPresence(io: Server<any, any, any, any>, projectId: string, taskId: string) {
  io.to(`project:${projectId}`).emit('call:presence', getSnapshotEntry(taskId));
}

function removeSocketFromTask(
  io: Server<any, any, any, any>,
  socketId: string,
  userId: string,
  taskId: string,
) {
  const usersMap = tasksInCall.get(taskId);
  if (!usersMap) return;

  const userSockets = usersMap.get(userId);
  if (!userSockets || !userSockets.has(socketId)) return;

  userSockets.delete(socketId);
  let membershipChanged = false;
  if (userSockets.size === 0) {
    usersMap.delete(userId);
    membershipChanged = true;
  }

  const projectId = taskProjectMap.get(taskId);
  if (usersMap.size === 0) {
    tasksInCall.delete(taskId);
    taskProjectMap.delete(taskId);
  }

  const tracked = socketTasks.get(socketId);
  if (tracked) {
    tracked.delete(taskId);
    if (tracked.size === 0) socketTasks.delete(socketId);
  }

  if (membershipChanged && projectId) {
    broadcastTaskPresence(io, projectId, taskId);
  }
}

export function sendProjectCallPresenceSnapshot(
  socket: Socket<any, any, any, any>,
  projectId: string,
) {
  const snapshot: CallPresencePayload[] = [];
  for (const [taskId, pid] of taskProjectMap.entries()) {
    if (pid === projectId && (tasksInCall.get(taskId)?.size ?? 0) > 0) {
      snapshot.push(getSnapshotEntry(taskId));
    }
  }
  socket.emit('call:presence:snapshot', snapshot);
}

export function registerCallPresenceHandlers(
  io: Server<any, any, any, any>,
  socket: Socket<any, any, any, any>,
) {
  const userId = socket.data.userId as string;

  socket.on('call:join', async (payload: { taskId?: string } | undefined, ack?: (ok: boolean) => void) => {
    try {
      const taskId = payload?.taskId;
      if (!taskId || typeof taskId !== 'string' || !Types.ObjectId.isValid(taskId)) {
        return ack?.(false);
      }

      const task = await Task.findById(taskId).select('project').lean();
      if (!task) return ack?.(false);

      const projectId = String(task.project);
      const project = await Project.findById(projectId).select('owner members').lean();
      if (!project) return ack?.(false);

      const allowed =
        String(project.owner) === userId ||
        project.members.some((m) => String(m.user) === userId);
      if (!allowed) return ack?.(false);

      taskProjectMap.set(taskId, projectId);

      let usersMap = tasksInCall.get(taskId);
      if (!usersMap) {
        usersMap = new Map();
        tasksInCall.set(taskId, usersMap);
      }

      const wasInCall = usersMap.has(userId);
      let userSockets = usersMap.get(userId);
      if (!userSockets) {
        userSockets = new Set();
        usersMap.set(userId, userSockets);
      }
      userSockets.add(socket.id);

      let tracked = socketTasks.get(socket.id);
      if (!tracked) {
        tracked = new Set();
        socketTasks.set(socket.id, tracked);
      }
      tracked.add(taskId);

      if (!wasInCall) {
        broadcastTaskPresence(io, projectId, taskId);
      }

      ack?.(true);
    } catch (err) {
      logger.error({ err }, 'call:join failed');
      ack?.(false);
    }
  });

  socket.on('call:leave', (payload: { taskId?: string } | undefined) => {
    const taskId = payload?.taskId;
    if (!taskId || typeof taskId !== 'string') return;
    removeSocketFromTask(io, socket.id, userId, taskId);
  });
}

export function cleanupSocketCallPresence(
  io: Server<any, any, any, any>,
  socket: Socket<any, any, any, any>,
) {
  const userId = socket.data.userId as string;
  const tracked = socketTasks.get(socket.id);
  if (!tracked) return;

  for (const taskId of Array.from(tracked)) {
    removeSocketFromTask(io, socket.id, userId, taskId);
  }
}
