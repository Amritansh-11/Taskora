import { asyncHandler } from '../utils/asyncHandler';
import { ok } from '../utils/apiResponse';
import { createTaskCallToken } from '../services/callService';
import { UnauthorizedError } from '../utils/errors';

export const issueCallToken = asyncHandler(async (req, res) => {
  if (!req.user) throw new UnauthorizedError();
  const result = await createTaskCallToken(req.params.taskId, req.user.id);
  return ok(res, result);
});
