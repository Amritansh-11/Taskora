import { Types } from 'mongoose';
import { Activity, type ActivityAction } from '../models/Activity';
import { CACHE_TTL, cacheService } from '../cache/cacheService';

export interface ActivityInput {
  project: string | Types.ObjectId;
  actor: string | Types.ObjectId;
  action: ActivityAction;
  target?: { kind: 'task' | 'project' | 'user' | 'file'; id: string | Types.ObjectId };
  metadata?: Record<string, unknown>;
}

interface ActivityPageResult {
  items: unknown[];
  nextCursor: string | null;
}

function isActivityPageResult(v: unknown): v is ActivityPageResult {
  if (typeof v !== 'object' || v === null) return false;
  const obj = v as { items?: unknown; nextCursor?: unknown };
  return (
    Array.isArray(obj.items) &&
    (obj.nextCursor === null || typeof obj.nextCursor === 'string')
  );
}

export async function invalidateProjectActivityCache(projectId: string): Promise<void> {
  await cacheService.invalidateScope(`activity:${projectId}`);
}

export async function logActivity(input: ActivityInput): Promise<void> {
  // Fire-and-forget. We catch internally so a logging failure never breaks a write.
  try {
    await Activity.create({
      project: new Types.ObjectId(String(input.project)),
      actor: new Types.ObjectId(String(input.actor)),
      action: input.action,
      target: input.target
        ? { kind: input.target.kind, id: new Types.ObjectId(String(input.target.id)) }
        : undefined,
      metadata: input.metadata,
    });
    await invalidateProjectActivityCache(String(input.project));
  } catch {
    /* swallow */
  }
}

export async function listActivity(projectId: string, limit: number, cursor?: string) {
  const loader = async (): Promise<ActivityPageResult> => {
    const q: Record<string, unknown> = { project: projectId };
    if (cursor && Types.ObjectId.isValid(cursor)) {
      q._id = { $lt: new Types.ObjectId(cursor) };
    }
    const items = await Activity.find(q)
      .sort({ _id: -1 })
      .limit(limit + 1)
      .populate('actor', 'name email avatarUrl')
      .lean();
    const hasMore = items.length > limit;
    const slice = hasMore ? items.slice(0, limit) : items;
    return {
      items: slice,
      nextCursor: hasMore ? String(slice[slice.length - 1]!._id) : null,
    };
  };

  if (cursor) return loader();

  return cacheService.getOrSetScoped({
    scope: `activity:${projectId}`,
    subKey: `first:${limit}`,
    ttlSeconds: CACHE_TTL.ACTIVITY_FIRST_PAGE,
    validate: isActivityPageResult,
    loader,
  });
}
