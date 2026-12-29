import { Router } from 'express';
import { Types } from 'mongoose';
import { requireAuth } from '../middleware/auth';
import { asyncHandler } from '../utils/asyncHandler';
import { ok, noContent } from '../utils/apiResponse';
import { Notification } from '../models/Notification';
import { UnauthorizedError } from '../utils/errors';

const r = Router();

r.use(requireAuth);

r.get(
  '/',
  asyncHandler(async (req, res) => {
    if (!req.user) throw new UnauthorizedError();
    const limit = Math.min(Number(req.query.limit) || 30, 100);
    const userId = new Types.ObjectId(req.user.id);
    const [items, unread] = await Promise.all([
      Notification.find({ user: userId })
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean(),
      Notification.countDocuments({ user: userId, read: false }),
    ]);
    return ok(res, items, { unread });
  }),
);

r.post(
  '/mark-read',
  asyncHandler(async (req, res) => {
    if (!req.user) throw new UnauthorizedError();
    const ids: string[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const filter: Record<string, unknown> = { user: new Types.ObjectId(req.user.id) };
    if (ids.length) filter._id = { $in: ids.map((id) => new Types.ObjectId(id)) };
    await Notification.updateMany(filter, { $set: { read: true } });
    return noContent(res);
  }),
);

export const notificationsRouter = r;
