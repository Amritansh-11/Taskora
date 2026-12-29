import { Types } from 'mongoose';
import { Comment } from '../models/Comment';
import { Notification } from '../models/Notification';
import { Project, type ProjectRole } from '../models/Project';
import { Task } from '../models/Task';
import { User } from '../models/User';
import { emitToUser } from '../sockets/emit';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors';

function extractMentionedMemberIds(
  body: string,
  explicitMentionIds: string[] | undefined,
  members: { _id: Types.ObjectId; name: string; email: string }[],
): Types.ObjectId[] {
  const memberById = new Map(members.map((m) => [String(m._id), m]));
  const matchedIds = new Set<string>();

  if (Array.isArray(explicitMentionIds)) {
    for (const id of explicitMentionIds) {
      if (memberById.has(id)) matchedIds.add(id);
    }
  }

  const lowerBody = body.toLowerCase();
  const tokenRegex = /(?:^|[\s(])@([a-zA-Z0-9._-]+)/g;
  const tokens = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = tokenRegex.exec(body)) !== null) {
    tokens.add(m[1]!.toLowerCase());
  }

  for (const member of members) {
    const emailPrefix = member.email.split('@')[0]?.toLowerCase() ?? '';
    const trimmedName = member.name.trim().toLowerCase();
    const compactName = trimmedName.replace(/\s+/g, '');

    if (
      tokens.has(emailPrefix) ||
      tokens.has(trimmedName) ||
      tokens.has(compactName) ||
      (trimmedName.length > 0 &&
        new RegExp(`(?:^|[\\s(])@${trimmedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[\\s.,!?:;)])`).test(
          lowerBody,
        ))
    ) {
      matchedIds.add(String(member._id));
    }
  }

  return Array.from(matchedIds).map((id) => new Types.ObjectId(id));
}

export async function listComments(
  projectId: string,
  taskId: string,
  page: number,
  limit: number,
) {
  const taskExists = await Task.exists({ _id: taskId, project: projectId });
  if (!taskExists) throw new NotFoundError('Task not found');

  const filter = {
    projectId: new Types.ObjectId(projectId),
    taskId: new Types.ObjectId(taskId),
  };

  const [items, total] = await Promise.all([
    Comment.find(filter)
      .sort({ createdAt: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('authorId', 'name email avatarUrl')
      .populate('mentions', 'name email avatarUrl')
      .lean(),
    Comment.countDocuments(filter),
  ]);

  return { items, total };
}

export async function createComment(opts: {
  projectId: string;
  taskId: string;
  authorId: string;
  body: string;
  parentId?: string | null;
  mentions?: string[];
  projectSummary?: { _id: string; name: string; memberIds: string[] };
}) {
  const [task, projectData] = await Promise.all([
    Task.findOne({ _id: opts.taskId, project: opts.projectId })
      .select('_id title project')
      .lean(),
    opts.projectSummary
      ? Promise.resolve(opts.projectSummary)
      : Project.findById(opts.projectId)
          .select('_id owner members')
          .lean()
          .then((p) =>
            p
              ? {
                  _id: String(p._id),
                  name: '',
                  memberIds: Array.from(
                    new Set([String(p.owner), ...p.members.map((m) => String(m.user))]),
                  ),
                }
              : null,
          ),
  ]);
  if (!task) throw new NotFoundError('Task not found');
  if (!projectData) throw new NotFoundError('Project not found');

  if (opts.parentId) {
    const parent = await Comment.findOne({
      _id: opts.parentId,
      taskId: task._id,
      projectId: task.project,
    })
      .select('_id parentId')
      .lean();
    if (!parent) throw new NotFoundError('Parent comment not found');
    if (parent.parentId) {
      throw new BadRequestError('Replies are limited to 1 level');
    }
  }

  const memberIds = projectData.memberIds.map((id) => new Types.ObjectId(id));

  const projectMembers = await User.find({ _id: { $in: memberIds } })
    .select('_id name email')
    .lean();

  const resolvedMentions = extractMentionedMemberIds(
    opts.body,
    opts.mentions,
    projectMembers,
  );

  const comment = await Comment.create({
    taskId: task._id,
    projectId: task.project,
    authorId: new Types.ObjectId(opts.authorId),
    body: opts.body,
    parentId: opts.parentId ? new Types.ObjectId(opts.parentId) : null,
    mentions: resolvedMentions,
  });

  const populated = await Comment.findById(comment._id)
    .populate('authorId', 'name email avatarUrl')
    .populate('mentions', 'name email avatarUrl')
    .lean();

  const author = projectMembers.find((u) => String(u._id) === opts.authorId);
  const authorName = author?.name || 'Someone';

  const notifyUserIds = resolvedMentions.filter((id) => String(id) !== opts.authorId);
  if (notifyUserIds.length > 0) {
    const notifDocs = notifyUserIds.map((userId) => ({
      user: userId,
      kind: 'task.mentioned' as const,
      project: task.project,
      task: task._id,
      actor: new Types.ObjectId(opts.authorId),
      message: `${authorName} mentioned you on "${task.title}"`,
    }));
    const createdNotifs = await Notification.insertMany(notifDocs);
    for (const notif of createdNotifs) {
      emitToUser(String(notif.user), 'notification', notif.toJSON());
    }
  }

  return populated!;
}

export async function deleteComment(opts: {
  projectId: string;
  taskId: string;
  commentId: string;
  callerId: string;
  callerRole: ProjectRole;
}) {
  const comment = await Comment.findOne({
    _id: opts.commentId,
    projectId: opts.projectId,
    taskId: opts.taskId,
  });
  if (!comment) throw new NotFoundError('Comment not found');

  const isAuthor = String(comment.authorId) === opts.callerId;
  const isAdmin = opts.callerRole === 'admin';
  if (!isAuthor && !isAdmin) {
    throw new ForbiddenError('Only the comment author or a project admin can delete this comment');
  }

  const replies = await Comment.find({
    parentId: comment._id,
    projectId: opts.projectId,
    taskId: opts.taskId,
  })
    .select('_id')
    .lean();

  const deletedIds = [String(comment._id), ...replies.map((r) => String(r._id))];

  await Comment.deleteMany({
    _id: { $in: deletedIds.map((id) => new Types.ObjectId(id)) },
    projectId: opts.projectId,
    taskId: opts.taskId,
  });

  return { commentId: String(comment._id), deletedIds };
}
