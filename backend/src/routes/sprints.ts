import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { requireProjectRole } from '../middleware/rbac';
import { validate } from '../middleware/validate';
import { sprintCreateSchema, sprintParamsSchema } from '../validators/sprint.validator';
import * as ctrl from '../controllers/sprint.controller';

const r = Router({ mergeParams: true });

r.use(requireAuth);

r.get('/', requireProjectRole('viewer'), validate(sprintParamsSchema, 'params'), ctrl.list);
r.post('/', requireProjectRole('member'), validate(sprintParamsSchema, 'params'), validate(sprintCreateSchema), ctrl.create);

export const sprintsRouter = r;
