import { Types } from 'mongoose';
import { Sprint, type SprintStatus } from '../models/Sprint';

export async function listSprints(projectId: string) {
  return Sprint.find({ projectId: new Types.ObjectId(projectId) })
    .sort({ startDate: 1, createdAt: 1 })
    .lean();
}

export async function createSprint(
  projectId: string,
  input: { name: string; startDate: Date; endDate: Date; status?: SprintStatus },
) {
  return Sprint.create({
    projectId: new Types.ObjectId(projectId),
    name: input.name,
    startDate: input.startDate,
    endDate: input.endDate,
    status: input.status ?? 'planned',
  });
}
