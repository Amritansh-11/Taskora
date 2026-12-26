import { z } from 'zod';
import { objectId } from './project';

export const commentParamsSchema = z.object({
  projectId: objectId,
  taskId: objectId,
});

export const commentIdParamsSchema = z.object({
  projectId: objectId,
  taskId: objectId,
  commentId: objectId,
});

export const commentListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const commentCreateSchema = z.object({
  body: z.string().trim().min(1, 'Comment cannot be empty').max(2000),
  parentId: objectId.nullable().optional(),
  mentions: z.array(objectId).max(20).optional(),
});
