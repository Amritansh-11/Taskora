import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { requireProjectRole } from '../middleware/rbac';
import { validate } from '../middleware/validate';
import {
  commentCreateSchema,
  commentIdParamsSchema,
  commentListQuery,
  commentParamsSchema,
} from '../validators/comment.validator';
import * as ctrl from '../controllers/comment.controller';

const r = Router({ mergeParams: true });

r.use(requireAuth);

r.get('/', requireProjectRole('viewer'), validate(commentParamsSchema, 'params'), validate(commentListQuery, 'query'), ctrl.list);
r.post('/', requireProjectRole('member'), validate(commentParamsSchema, 'params'), validate(commentCreateSchema), ctrl.create);
r.delete('/:commentId', requireProjectRole('viewer'), validate(commentIdParamsSchema, 'params'), ctrl.remove);

export const commentsRouter = r;
