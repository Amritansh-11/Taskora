import { Types } from 'mongoose';
import { Project } from '../models/Project';
import { Task } from '../models/Task';
import { escapeRegex } from '../utils/regex';

const MAX_SEARCH_PROJECTS = 200;

export async function searchWorkspace(userId: string, rawQuery: string) {
  const q = rawQuery.trim();
  const uid = new Types.ObjectId(userId);
  const regex = q ? new RegExp(escapeRegex(q), 'i') : null;
  const memberFilter = { $or: [{ owner: uid }, { 'members.user': uid }] };

  const [memberProjects, queriedProjects] = await Promise.all([
    Project.find(memberFilter)
      .select('_id name status')
      .sort({ updatedAt: -1 })
      .limit(MAX_SEARCH_PROJECTS)
      .lean(),
    regex
      ? Project.find({
          $and: [memberFilter, { $or: [{ name: regex }, { description: regex }] }],
        })
          .select('_id name status')
          .sort({ updatedAt: -1 })
          .limit(5)
          .lean()
      : Promise.resolve(null),
  ]);

  const projectNameById = new Map(memberProjects.map((p) => [String(p._id), p.name]));
  const memberProjectIds = memberProjects.map((p) => p._id);

  if (memberProjectIds.length === 0) {
    return { projects: [], tasks: [] };
  }

  const matchingProjects = (queriedProjects ?? memberProjects.slice(0, 5)).map((p) => ({
    _id: String(p._id),
    name: p.name,
    status: p.status,
  }));

  if (queriedProjects) {
    for (const p of queriedProjects) {
      projectNameById.set(String(p._id), p.name);
    }
  }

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
