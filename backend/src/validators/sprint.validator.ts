import { z } from 'zod';
import { objectId } from './project';

export const sprintParamsSchema = z.object({
  projectId: objectId,
});

export const sprintCreateSchema = z
  .object({
    name: z.string().trim().min(1, 'Sprint name is required').max(120),
    startDate: z.coerce.date(),
    endDate: z.coerce.date(),
    status: z.enum(['planned', 'active', 'completed']).optional(),
  })
  .refine((d) => d.endDate >= d.startDate, {
    message: 'End date must be on or after start date',
    path: ['endDate'],
  });
