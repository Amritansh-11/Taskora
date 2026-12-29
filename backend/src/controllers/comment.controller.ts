import { asyncHandler } from '../utils/asyncHandler';
import { created, ok } from '../utils/apiResponse';
import { UnauthorizedError } from '../utils/errors';
import * as svc from '../services/comment.service';
import { emitToProject } from '../sockets/emit';

export const list = asyncHandler(async (req, res) => {
  const { page, limit } = req.query as unknown as { page: number; limit: number };
  const result = await svc.listComments(req.projectId!, req.params.taskId, page, limit);
  return ok(res, result.items, {
    page,
    limit,
    total: result.total,
    totalPages: Math.ceil(result.total / limit),
  });
});

export const create = asyncHandler(async (req, res) => {
  if (!req.user) throw new UnauthorizedError();

  const comment = await svc.createComment({
    projectId: req.projectId!,
    taskId: req.params.taskId,
    authorId: req.user.id,
    body: req.body.body,
    parentId: req.body.parentId,
    mentions: req.body.mentions,
    projectSummary: req.project
      ? { _id: req.project._id, name: req.project.name, memberIds: req.project.memberIds }
      : undefined,
  });

  emitToProject(req.projectId!, 'comment:created', {
    taskId: req.params.taskId,
    comment,
  });

  return created(res, comment);
});

export const remove = asyncHandler(async (req, res) => {
  if (!req.user) throw new UnauthorizedError();

  const result = await svc.deleteComment({
    projectId: req.projectId!,
    taskId: req.params.taskId,
    commentId: req.params.commentId,
    callerId: req.user.id,
    callerRole: req.projectRole!,
  });

  emitToProject(req.projectId!, 'comment:deleted', {
    taskId: req.params.taskId,
    commentId: result.commentId,
    deletedIds: result.deletedIds,
  });

  return ok(res, result);
});
