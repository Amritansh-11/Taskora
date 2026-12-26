import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import * as ctrl from '../controllers/search.controller';

const searchQuerySchema = z.object({
  q: z.string().trim().max(100, 'Search query cannot exceed 100 characters').default(''),
});

const r = Router();

r.use(requireAuth);
r.get('/', validate(searchQuerySchema, 'query'), ctrl.search);

export const searchRouter = r;
