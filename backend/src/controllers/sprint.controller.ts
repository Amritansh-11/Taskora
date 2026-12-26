import { asyncHandler } from '../utils/asyncHandler';
import { created, ok } from '../utils/apiResponse';
import { UnauthorizedError } from '../utils/errors';
import * as svc from '../services/sprint.service';

export const list = asyncHandler(async (req, res) => {
  const items = await svc.listSprints(req.projectId!);
  return ok(res, items);
});

export const create = asyncHandler(async (req, res) => {
  if (!req.user) throw new UnauthorizedError();
  const sprint = await svc.createSprint(req.projectId!, req.body);
  return created(res, sprint.toJSON());
});
