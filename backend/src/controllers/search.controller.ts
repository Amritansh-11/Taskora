import { asyncHandler } from '../utils/asyncHandler';
import { ok } from '../utils/apiResponse';
import { UnauthorizedError } from '../utils/errors';
import { searchWorkspace } from '../services/search.service';

export const search = asyncHandler(async (req, res) => {
  if (!req.user) throw new UnauthorizedError();
  const q = ((req.query as { q?: string }).q ?? '').toString();
  const result = await searchWorkspace(req.user.id, q);
  return ok(res, result);
});
