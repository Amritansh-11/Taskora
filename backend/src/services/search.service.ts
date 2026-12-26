import { Types } from 'mongoose';
import { Project } from '../models/Project';
import { Task } from '../models/Task';

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function searchWorkspace(userId: string, rawQuery: string) {
  const q = rawQuery.trim();
  const uid = new Types.ObjectId(userId);

  const memberProjects = await Project.find({
    $or: [{ owner: uid }, { 'members.user': uid }],
  })
    .select('_id name description status updatedAt')
    .sort({ updatedAt: -1 })
    .lean();

  const projectNameById = new Map(memberProjects.map((p) => [String(p._id), p.name]));
  const memberProjectIds = memberProjects.map((p) => p._id);

  if (memberProjectIds.length === 0) {
    return { projects: [], tasks: [] };
  }

  const regex = q ? new RegExp(escapeRegex(q), 'i') : null;

  const matchingProjects = (
    regex
      ? memberProjects.filter((p) => regex.test(p.name) || (p.description ? regex.test(p.description) : false))
      : memberProjects
  )
    .slice(0, 5)
    .map((p) => ({
      _id: String(p._id),
      name: p.name,
      status: p.status,
    }));

  const taskFilter: Record<string, unknown> = {
    project: { $in: memberProjectIds },
  };
  if (regex) {
    taskFilter.$or = [{ title: regex }, { description: regex }];
  }

  const matchingTasks = await Task.find(taskFilter)
    .select('_id title status priority project updatedAt')
    .sort({ updatedAt: -1 })
    .limit(10)
    .lean();

  return {
    projects: matchingProjects,
    tasks: matchingTasks.map((t) => ({
      _id: String(t._id),
      title: t.title,
      status: t.status,
      priority: t.priority,
      projectId: String(t.project),
      projectName: projectNameById.get(String(t.project)) ?? 'Project',
    })),
  };
}
