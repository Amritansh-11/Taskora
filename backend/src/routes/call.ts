import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { objectId } from '../validators/project';
import * as ctrl from '../controllers/callController';

const taskCallParamsSchema = z.object({
  taskId: objectId,
});

const r = Router();

r.use(requireAuth);

r.post('/:taskId/call/token', validate(taskCallParamsSchema, 'params'), ctrl.issueCallToken);

export const callRouter = r;
