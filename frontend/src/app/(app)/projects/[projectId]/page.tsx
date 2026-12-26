'use client';

import { use, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, PenTool, Plus, Settings2, ShieldAlert } from 'lucide-react';
import { api, apiRaw } from '@/lib/api';
import { joinProject, leaveProject } from '@/lib/socket';
import { useTasks } from '@/store/tasks';
import { useAuth } from '@/store/auth';
import type { Project, Task, Role } from '@/lib/types';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { KanbanBoard } from '@/components/kanban-board';
import { TaskFilters, type TaskFilterState } from '@/components/task-filters';
import { ProjectMembersPanel } from '@/components/project-members-panel';
import { CreateTaskDialog } from '@/components/create-task-dialog';
import { EditProjectDialog } from '@/components/edit-project-dialog';
import { ArchiveProjectDialog } from '@/components/archive-project-dialog';
import { TransferOwnershipDialog } from '@/components/transfer-ownership-dialog';
import { DeleteProjectDialog } from '@/components/delete-project-dialog';
import { cn, initials } from '@/lib/utils';

const EMPTY_TASK_MAP: Record<string, Task> = {};
const EMPTY_PRESENCE: Record<string, Set<string>> = {};

type DialogType = 'edit' | 'archive' | 'transfer' | 'delete' | null;

export default function ProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = use(params);
  const router = useRouter();

  const [project, setProject] = useState<Project | null>(null);
  const [tasksLoaded, setTasksLoaded] = useState(false);
  const [activeDialog, setActiveDialog] = useState<DialogType>(null);
  const [filters, setFilters] = useState<TaskFilterState>({
    search: '',
    status: 'all',
    priority: 'all',
    sort: '-updatedAt',
  });
  const setMany = useTasks((s) => s.setMany);
  const tasksMap = useTasks((s) => s.byProject[projectId] ?? EMPTY_TASK_MAP);
  const presenceMap = useTasks((s) => s.presence[projectId] ?? EMPTY_PRESENCE);
  const me = useAuth((s) => s.user);

  useEffect(() => {
    joinProject(projectId);
    return () => {
      leaveProject(projectId);
    };
  }, [projectId]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const p = await api<Project>(`/api/projects/${projectId}`);
      if (alive) setProject(p);
    })();
    return () => {
      alive = false;
    };
  }, [projectId]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const qs = new URLSearchParams();
      if (filters.search) qs.set('search', filters.search);
      if (filters.status !== 'all') qs.set('status', filters.status);
      if (filters.priority !== 'all') qs.set('priority', filters.priority);
      qs.set('sort', filters.sort);
      qs.set('limit', '100');
      const res = await apiRaw<Task[]>(`/api/projects/${projectId}/tasks?${qs.toString()}`);
      if (alive) {
        setMany(projectId, res.data);
        setTasksLoaded(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [projectId, filters, setMany]);

  const onlineUsers = useMemo(() => {
    if (!project) return [];
    const activeIds = new Set<string>();
    if (me?._id) activeIds.add(me._id);
    for (const userSet of Object.values(presenceMap)) {
      for (const uid of userSet) activeIds.add(uid);
    }

    const result: { id: string; name: string; isEditing: boolean }[] = [];
    const editingIds = new Set<string>();
    for (const userSet of Object.values(presenceMap)) {
      for (const uid of userSet) editingIds.add(uid);
    }

    for (const uid of activeIds) {
      if (me && uid === me._id) {
        result.push({ id: uid, name: `${me.name} (you)`, isEditing: editingIds.has(uid) });
        continue;
      }
      const member = project.members.find((m) => typeof m.user !== 'string' && m.user?._id === uid);
      if (member && typeof member.user !== 'string') {
        result.push({ id: uid, name: member.user.name, isEditing: editingIds.has(uid) });
      }
    }
    return result;
  }, [project, presenceMap, me]);

  if (!project) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-32 w-full rounded-lg" />
        <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
          <div className="space-y-4">
            <Skeleton className="h-12 w-full rounded-lg" />
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-72 rounded-lg" />
              ))}
            </div>
          </div>
          <Skeleton className="h-64 rounded-lg" />
        </div>
      </div>
    );
  }

  const myRole: Role | undefined = me
    ? typeof project.owner === 'string'
      ? undefined
      : project.owner._id === me._id
        ? 'admin'
        : project.members.find((m) => m.user._id === me._id)?.role
    : undefined;

  const canManage = myRole === 'admin';
  const canEdit = myRole === 'admin' || myRole === 'member';
  const tasks = Object.values(tasksMap);

  const closeDialog = () => setActiveDialog(null);
  const handleUnarchive = async () => {
    await apiRaw(`/api/projects/${projectId}`, {
      method: 'PATCH',
      body: { status: 'active' },
    });
    router.push('/dashboard');
  };

  return (
    <>
      <EditProjectDialog
        open={activeDialog === 'edit'}
        project={project}
        onClose={closeDialog}
        onUpdated={(updated) => {
          setProject(updated);
          closeDialog();
        }}
      />
      <ArchiveProjectDialog
        open={activeDialog === 'archive'}
        projectId={project._id}
        projectName={project.name}
        onClose={closeDialog}
        onArchived={() => router.push('/dashboard')}
      />
      <TransferOwnershipDialog
        open={activeDialog === 'transfer'}
        project={project}
        onClose={closeDialog}
        onTransferred={() => router.push('/dashboard')}
      />
      <DeleteProjectDialog
        open={activeDialog === 'delete'}
        projectId={project._id}
        projectName={project.name}
        onClose={closeDialog}
        onDeleted={() => router.push('/dashboard')}
      />

      <div className="animate-enter space-y-6">
        {/* Project header */}
        <section className="rounded-lg border bg-card p-5 shadow-sm sm:p-6">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <Button
                variant="ghost"
                size="sm"
                asChild
                className="-ml-2.5 mb-2 h-8 rounded-md px-2.5 font-mono text-xs text-muted-foreground hover:text-foreground"
              >
                <Link href="/dashboard">
                  <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
                  Dashboard
                </Link>
              </Button>

              <div className="flex flex-wrap items-center gap-3">
                <h1 className="font-serif text-3xl font-normal tracking-tight text-foreground sm:text-4xl">
                  {project.name}
                </h1>
                <span
                  className={cn(
                    'rounded border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider',
                    project.status === 'active'
                      ? 'border-foreground/20 bg-muted/60 text-foreground'
                      : 'border-border bg-background text-muted-foreground',
                  )}
                >
                  {project.status}
                </span>
              </div>

              {project.description && (
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                  {project.description}
                </p>
              )}
            </div>

            <div className="flex shrink-0 flex-col items-start gap-2.5 sm:items-end">
              <div
                className="inline-flex flex-wrap items-center gap-2 rounded-md border bg-background px-2.5 py-1.5 font-mono text-[11px] text-muted-foreground"
                aria-label="Live online collaborators"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                <span className="font-medium text-foreground">LIVE</span>
                <span className="text-border">|</span>
                <div className="flex items-center -space-x-1.5">
                  {onlineUsers.slice(0, 4).map((u) => (
                    <span
                      key={u.id}
                      title={u.isEditing ? `${u.name} — editing` : `${u.name} — online`}
                      className={cn(
                        'flex h-5 w-5 items-center justify-center rounded-full border border-background bg-muted text-[9px] font-medium text-foreground',
                        u.isEditing && 'ring-1 ring-emerald-600 dark:ring-emerald-400',
                      )}
                    >
                      {initials(u.name)}
                    </span>
                  ))}
                </div>
                <span className="max-w-[190px] truncate">
                  {onlineUsers.map((u) => u.name).join(', ') || 'Online'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  asChild
                  className="rounded-md font-mono text-xs tracking-wide transition-transform active:scale-[0.98]"
                >
                  <Link href={`/projects/${projectId}/whiteboard`}>
                    <PenTool className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    Whiteboard
                  </Link>
                </Button>

                {canEdit && (
                  <CreateTaskDialog projectId={projectId} members={project.members} defaultStatus="todo">
                    <Button
                      size="sm"
                      className="rounded-md font-mono text-xs tracking-wide transition-transform active:scale-[0.98]"
                    >
                      <Plus className="mr-1.5 h-3.5 w-3.5" />
                      New task
                    </Button>
                  </CreateTaskDialog>
                )}
              </div>
            </div>
          </div>
        </section>

        <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
          <div className="min-w-0 space-y-4">
            <TaskFilters value={filters} onChange={setFilters} />
            {!tasksLoaded ? (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-72 rounded-lg" />
                ))}
              </div>
            ) : (
              <KanbanBoard
                projectId={projectId}
                tasks={tasks}
                members={project.members}
                canEdit={canEdit}
                canDelete={canManage}
              />
            )}
          </div>

          <aside className="space-y-5">
            <ProjectMembersPanel project={project} canManage={canManage} onUpdated={setProject} />

            {canManage && (
              <div className="space-y-4">
                <div className="overflow-hidden rounded-lg border bg-card">
                  <div className="flex items-center gap-2 border-b px-4 py-3">
                    <Settings2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    <div>
                      <p className="text-sm font-semibold tracking-tight text-foreground">
                        Project settings
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Manage name, description and status
                      </p>
                    </div>
                  </div>
                  <SettingsRow
                    label="Edit project"
                    desc="Update the project name or description."
                  >
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-md font-mono text-xs"
                      onClick={() => setActiveDialog('edit')}
                    >
                      Edit
                    </Button>
                  </SettingsRow>
                  {project.status === 'archived' ? (
                    <SettingsRow
                      label="Unarchive project"
                      desc="Restore this project back to active."
                    >
                      <Button
                        variant="outline"
                        size="sm"
                        className="rounded-md font-mono text-xs"
                        onClick={handleUnarchive}
                      >
                        Unarchive
                      </Button>
                    </SettingsRow>
                  ) : (
                    <SettingsRow
                      label="Archive project"
                      desc="Hide from active views."
                    >
                      <Button
                        variant="outline"
                        size="sm"
                        className="rounded-md font-mono text-xs"
                        onClick={() => setActiveDialog('archive')}
                      >
                        Archive
                      </Button>
                    </SettingsRow>
                  )}
                </div>

                <div className="overflow-hidden rounded-lg border border-destructive/30 bg-card">
                  <div className="flex items-center gap-2 border-b border-destructive/20 bg-destructive/5 px-4 py-3">
                    <ShieldAlert className="h-4 w-4 text-destructive" aria-hidden="true" />
                    <div>
                      <p className="text-sm font-semibold tracking-tight text-destructive">
                        Danger zone
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Irreversible actions. Please be certain.
                      </p>
                    </div>
                  </div>
                  <SettingsRow
                    label="Transfer ownership"
                    desc="Assign a new owner. You will lose admin access."
                  >
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setActiveDialog('transfer')}
                      className="rounded-md border-destructive/30 font-mono text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                      Transfer
                    </Button>
                  </SettingsRow>
                  <SettingsRow
                    label="Delete project"
                    desc="Permanently delete this project and all tasks."
                  >
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setActiveDialog('delete')}
                      className="rounded-md border-destructive/30 font-mono text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                      Delete
                    </Button>
                  </SettingsRow>
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>
    </>
  );
}

function SettingsRow({
  label,
  desc,
  children,
}: {
  label: string;
  desc: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border/60 px-4 py-3 last:border-b-0">
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">{label}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{desc}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}
