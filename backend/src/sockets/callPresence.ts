import { Types } from 'mongoose';
import type { Server, Socket } from 'socket.io';
import { Project } from '../models/Project';
import { Task } from '../models/Task';
import { User } from '../models/User';
import { Notification } from '../models/Notification';
import { logActivity } from '../services/activityService';
import { emitToUser } from './emit';
import { logger } from '../config/logger';

const CALL_NOTIFY_COOLDOWN_MS = 5 * 60 * 1000;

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
// taskId -> timestamp (ms) of last call_started notification
const lastCallStartedAt = new Map<string, number>();

async function notifyProjectMembersCallStarted(
  taskId: string,
  taskTitle: string,
  project: { _id: Types.ObjectId; owner: Types.ObjectId; members: { user: Types.ObjectId }[] },
  starterId: string,
) {
  try {
    const now = Date.now();
    const lastSent = lastCallStartedAt.get(taskId) ?? 0;
    if (now - lastSent < CALL_NOTIFY_COOLDOWN_MS) return;
    lastCallStartedAt.set(taskId, now);

    const starter = await User.findById(starterId).select('name').lean();
    const starterName = starter?.name || 'Someone';
    const message = `${starterName} started a video call on ${taskTitle}`;

    const recipientIds = new Set<string>();
    recipientIds.add(String(project.owner));
    for (const m of project.members) {
      recipientIds.add(String(m.user));
    }
    recipientIds.delete(starterId);

    if (recipientIds.size > 0) {
      const docs = Array.from(recipientIds).map((recipientId) => ({
        user: new Types.ObjectId(recipientId),
        kind: 'call_started' as const,
        project: project._id,
        task: new Types.ObjectId(taskId),
        actor: new Types.ObjectId(starterId),
        message,
      }));
      const created = await Notification.insertMany(docs);
      for (const doc of created) {
        emitToUser(String(doc.user), 'notification', doc.toJSON());
      }
    }

    await logActivity({
      project: project._id,
      actor: starterId,
      action: 'call_started',
      target: { kind: 'task', id: taskId },
      metadata: { taskTitle },
    });
  } catch (err) {
    logger.error({ err, taskId }, 'Failed to emit call_started notifications');
  }
}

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

      const task = await Task.findById(taskId).select('project title').lean();
      if (!task) return ack?.(false);

      const projectId = String(task.project);
      const project = await Project.findById(projectId).select('_id owner members').lean();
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

      if (!wasInCall && usersMap.size === 1) {
        await notifyProjectMembersCallStarted(taskId, task.title, project, userId);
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
