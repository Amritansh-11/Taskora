import { AccessToken } from 'livekit-server-sdk';
import { env } from '../config/env';
import { Project } from '../models/Project';
import { Task } from '../models/Task';
import { User } from '../models/User';
import { AppError, ForbiddenError, NotFoundError } from '../utils/errors';

export async function createTaskCallToken(
  taskId: string,
  userId: string,
): Promise<{ token: string; url: string }> {
  const task = await Task.findById(taskId).select('project').lean();
  if (!task) {
    throw new NotFoundError('Task not found');
  }

  const project = await Project.findById(task.project).select('owner members').lean();
  if (!project) {
    throw new NotFoundError('Project not found');
  }

  const isMember =
    String(project.owner) === userId ||
    project.members.some((m) => String(m.user) === userId);
  if (!isMember) {
    throw new ForbiddenError('You are not a member of this project');
  }

  if (!env.LIVEKIT_URL || !env.LIVEKIT_API_KEY || !env.LIVEKIT_API_SECRET) {
    throw new AppError(
      'Group video calls are not configured on this server',
      503,
      'CALLS_NOT_CONFIGURED',
    );
  }

  const user = await User.findById(userId).select('name').lean();
  const at = new AccessToken(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET, {
    identity: userId,
    name: user?.name || 'Teammate',
    ttl: '1h',
  });
  at.addGrant({
    roomJoin: true,
    room: `task-${taskId}`,
    canPublish: true,
    canSubscribe: true,
  });

  const token = await at.toJwt();
  return { token, url: env.LIVEKIT_URL };
}
