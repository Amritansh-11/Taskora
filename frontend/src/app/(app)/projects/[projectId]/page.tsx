'use client';

import { use, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Paperclip, PenTool, Plus, Settings2, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { api, apiRaw, downloadProjectFile } from '@/lib/api';
import { joinProject, leaveProject } from '@/lib/socket';
import { useTasks } from '@/store/tasks';
import { useAuth } from '@/store/auth';
import type { Project, Task, Role, Sprint } from '@/lib/types';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { KanbanBoard } from '@/components/kanban-board';
import { TaskFilters, type TaskFilterState } from '@/components/task-filters';
import { ProjectMembersPanel } from '@/components/project-members-panel';
import { ProjectActivityPanel } from '@/components/project-activity-panel';
import { ProjectCalendar } from '@/components/project-calendar';
import { CreateTaskDialog } from '@/components/create-task-dialog';
import { EditProjectDialog } from '@/components/edit-project-dialog';
import { ArchiveProjectDialog } from '@/components/archive-project-dialog';
import { TransferOwnershipDialog } from '@/components/transfer-ownership-dialog';
import { DeleteProjectDialog } from '@/components/delete-project-dialog';
import { cn, initials } from '@/lib/utils';

const EMPTY_TASK_MAP: Record<string, Task> = {};
const EMPTY_PRESENCE: Record<string, Set<string>> = {};

type DialogType = 'edit' | 'archive' | 'transfer' | 'delete' | null;
type ProjectTab = 'kanban' | 'calendar' | 'members' | 'activity' | 'files';

const PROJECT_TABS: { id: ProjectTab; label: string }[] = [
  { id: 'kanban', label: 'Kanban' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'members', label: 'Members' },
  { id: 'activity', label: 'Activity' },
  { id: 'files', label: 'Files' },
];

export default function ProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = use(params);
  const router = useRouter();
  const searchParams = useSearchParams();

  const [project, setProject] = useState<Project | null>(null);
  const [sprints, setSprints] = useState<Sprint[]>([]);
  const [sprintFilter, setSprintFilter] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<ProjectTab>(() => {
    const q = searchParams.get('tab');
    return q === 'calendar' || q === 'members' || q === 'activity' || q === 'files' ? q : 'kanban';
  });
  const [sprintDialogOpen, setSprintDialogOpen] = useState(false);
  const [sprintName, setSprintName] = useState('');
  const [sprintStart, setSprintStart] = useState('');
  const [sprintEnd, setSprintEnd] = useState('');
  const [savingSprint, setSavingSprint] = useState(false);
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
    const q = searchParams.get('tab');
    if (q === 'kanban' || q === 'calendar' || q === 'members' || q === 'activity' || q === 'files') {
      setActiveTab(q);
    }
  }, [searchParams]);

  useEffect(() => {
    let alive = true;
    apiRaw<Sprint[]>(`/api/projects/${projectId}/sprints`)
      .then((res) => {
        if (alive) setSprints(res.data);
      })
      .catch(() => undefined);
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
      if (sprintFilter !== 'all') qs.set('sprintId', sprintFilter);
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
  }, [projectId, filters, sprintFilter, setMany]);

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
                  <CreateTaskDialog
                    projectId={projectId}
                    members={project.members}
                    sprints={sprints}
                    defaultStatus="todo"
                  >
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

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Project workspace views"
            className="inline-flex flex-wrap rounded-md border bg-muted/50 p-1"
          >
            {PROJECT_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={activeTab === t.id}
                onClick={() => setActiveTab(t.id)}
                className={cn(
                  'rounded px-3.5 py-1.5 font-mono text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  activeTab === t.id
                    ? 'bg-card font-medium text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {t.label}
              </button>
            ))}
          </div>

          {(activeTab === 'kanban' || activeTab === 'calendar') && (
            <div className="flex flex-wrap items-center gap-2">
              <Select value={sprintFilter} onValueChange={setSprintFilter}>
                <SelectTrigger
                  aria-label="Filter by sprint"
                  className="h-8 w-44 rounded-md border border-input bg-card font-mono text-xs"
                >
                  <SelectValue placeholder="All sprints" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All sprints</SelectItem>
                  {sprints.map((s) => (
                    <SelectItem key={s._id} value={s._id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {canEdit && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setSprintDialogOpen(true)}
                  className="h-8 rounded-md font-mono text-xs"
                >
                  <Plus className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                  Sprint
                </Button>
              )}
            </div>
          )}
        </div>

        <Dialog open={sprintDialogOpen} onOpenChange={setSprintDialogOpen}>
          <DialogContent className="sm:max-w-[420px]">
            <DialogHeader>
              <DialogTitle className="font-serif text-2xl font-normal tracking-tight">
                Create sprint
              </DialogTitle>
            </DialogHeader>
            <form
              className="space-y-4"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!sprintName.trim() || !sprintStart || !sprintEnd) return;
                setSavingSprint(true);
                try {
                  const createdSprint = await api<Sprint>(`/api/projects/${projectId}/sprints`, {
                    method: 'POST',
                    body: {
                      name: sprintName.trim(),
                      startDate: new Date(sprintStart).toISOString(),
                      endDate: new Date(sprintEnd).toISOString(),
                      status: 'planned',
                    },
                  });
                  setSprints((prev) => [...prev, createdSprint]);
                  setSprintName('');
                  setSprintStart('');
                  setSprintEnd('');
                  setSprintDialogOpen(false);
                  toast.success('Sprint created');
                } catch (err) {
                  toast.error((err as Error).message);
                } finally {
                  setSavingSprint(false);
                }
              }}
            >
              <div className="space-y-1.5">
                <Label htmlFor="sprint-name">Name</Label>
                <Input
                  id="sprint-name"
                  required
                  placeholder="Sprint 1"
                  value={sprintName}
                  onChange={(e) => setSprintName(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="sprint-start">Start date</Label>
                  <Input
                    id="sprint-start"
                    type="date"
                    required
                    value={sprintStart}
                    onChange={(e) => setSprintStart(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sprint-end">End date</Label>
                  <Input
                    id="sprint-end"
                    type="date"
                    required
                    value={sprintEnd}
                    onChange={(e) => setSprintEnd(e.target.value)}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button type="submit" disabled={savingSprint} className="rounded-md font-mono text-xs">
                  {savingSprint ? 'Creating…' : 'Create sprint'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        {activeTab === 'calendar' ? (
          <ProjectCalendar
            projectId={projectId}
            sprintId={sprintFilter}
            members={project.members}
            canEdit={canEdit}
            canDelete={canManage}
          />
        ) : activeTab === 'members' ? (
          <ProjectMembersPanel project={project} canManage={canManage} onUpdated={setProject} />
        ) : activeTab === 'activity' ? (
          <ProjectActivityPanel projectId={projectId} />
        ) : activeTab === 'files' ? (
          <div className="rounded-lg border bg-card p-5 shadow-sm">
            <h2 className="mb-3 text-sm font-semibold tracking-tight text-foreground">
              Project files
            </h2>
            {tasks.flatMap((t) =>
              t.attachments.map((a) => ({ ...a, taskTitle: t.title })),
            ).length === 0 ? (
              <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                No files attached to tasks yet.
              </p>
            ) : (
              <div className="space-y-2">
                {tasks.flatMap((t) =>
                  t.attachments.map((a) => (
                    <button
                      key={`${t._id}-${a.fileId}`}
                      type="button"
                      onClick={() => {
                        void downloadProjectFile({
                          projectId,
                          fileId: a.fileId,
                          filename: a.filename,
                          mimeType: a.mimeType,
                        }).catch((err) => {
                          toast.error((err as Error).message || 'Unable to download attachment');
                        });
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-md border px-3.5 py-2.5 text-left text-sm transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span className="truncate font-medium text-foreground">{a.filename}</span>
                        <span className="truncate font-mono text-[11px] text-muted-foreground">
                          ({t.title})
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                        {(a.size / 1024).toFixed(1)} KB
                      </span>
                    </button>
                  )),
                )}
              </div>
            )}
          </div>
        ) : (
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
        )}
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
