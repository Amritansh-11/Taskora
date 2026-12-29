import { Types } from 'mongoose';
import { Sprint, type SprintStatus } from '../models/Sprint';
import { CACHE_TTL, cacheService } from '../cache/cacheService';

function isSprintArray(v: unknown): v is unknown[] {
  return Array.isArray(v);
}

export async function invalidateProjectSprintCache(projectId: string) {
  await cacheService.invalidateScope(`sprints:${projectId}`);
}

export async function listSprints(projectId: string) {
  return cacheService.getOrSetScoped({
    scope: `sprints:${projectId}`,
    subKey: 'all',
    ttlSeconds: CACHE_TTL.SPRINT_LIST,
    validate: isSprintArray,
    loader: async () =>
      Sprint.find({ projectId: new Types.ObjectId(projectId) })
        .sort({ startDate: 1, createdAt: 1 })
        .lean(),
  });
}

export async function createSprint(
  projectId: string,
  input: { name: string; startDate: Date; endDate: Date; status?: SprintStatus },
) {
  const sprint = await Sprint.create({
    projectId: new Types.ObjectId(projectId),
    name: input.name,
    startDate: input.startDate,
    endDate: input.endDate,
    status: input.status ?? 'planned',
  });
  await invalidateProjectSprintCache(projectId);
  return sprint;
}
