'use client';

import { memo, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Calendar, MessageCircle, Paperclip, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { useTasks } from '@/store/tasks';
import type { ProjectMember, Task, TaskStatus } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { TaskDetailsDialog } from './task-details-dialog';
import { CreateTaskDialog } from './create-task-dialog';
import { TaskCallBadge } from './call/task-call-badge';
import { cn, initials } from '@/lib/utils';

const COLUMNS: { id: TaskStatus; label: string }[] = [
  { id: 'todo', label: 'To do' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'review', label: 'Review' },
  { id: 'completed', label: 'Completed' },
];

const PRIORITY_BADGE: Record<Task['priority'], string> = {
  low: 'border-border bg-background text-muted-foreground',
  medium: 'border-border bg-muted/70 text-foreground',
  high: 'border-foreground/40 bg-muted text-foreground',
  critical: 'border-foreground bg-foreground text-background',
};

export function KanbanBoard({
  projectId,
  tasks,
  members,
  canEdit,
  canDelete,
}: {
  projectId: string;
  tasks: Task[];
  members: ProjectMember[];
  canEdit: boolean;
  canDelete: boolean;
}) {
  const upsert = useTasks((s) => s.upsert);
  const searchParams = useSearchParams();
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  useEffect(() => {
    const taskFromQuery = searchParams.get('task');
    if (taskFromQuery) {
      setSelectedTaskId(taskFromQuery);
    }
  }, [searchParams]);

  const grouped = useMemo(() => {
    const m: Record<TaskStatus, Task[]> = { todo: [], in_progress: [], review: [], completed: [] };
    for (const t of tasks) m[t.status].push(t);
    return m;
  }, [tasks]);

  const handleStatusChange = async (task: Task, status: TaskStatus) => {
    if (!canEdit || status === task.status) return;
    // Optimistic update — replay if server rejects.
    const original = task.status;
    upsert(projectId, { ...task, status });
    try {
      const updated = await api<Task>(`/api/projects/${projectId}/tasks/${task._id}`, {
        method: 'PATCH',
        body: { status, expectedVersion: task.version },
      });
      upsert(projectId, updated);
    } catch (err) {
      upsert(projectId, { ...task, status: original });
      toast.error((err as Error).message);
    }
  };

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      {COLUMNS.map((col) => (
        <KanbanColumn
          key={col.id}
          column={col}
          tasks={grouped[col.id]}
          canEdit={canEdit}
          onCardClick={setSelectedTaskId}
          onDropStatus={(taskId) => {
            const t = tasks.find((x) => x._id === taskId);
            if (t) handleStatusChange(t, col.id);
          }}
          projectId={projectId}
          members={members}
        />
      ))}

      {selectedTaskId && (
        <TaskDetailsDialog
          projectId={projectId}
          taskId={selectedTaskId}
          members={members}
          canEdit={canEdit}
          canDelete={canDelete}
          onClose={() => setSelectedTaskId(null)}
        />
      )}
    </div>
  );
}

interface ColumnProps {
  column: { id: TaskStatus; label: string };
  tasks: Task[];
  canEdit: boolean;
  onCardClick: (taskId: string) => void;
  onDropStatus: (taskId: string) => void;
  projectId: string;
  members: ProjectMember[];
}

function KanbanColumn({
  column,
  tasks,
  canEdit,
  onCardClick,
  onDropStatus,
  projectId,
  members,
}: ColumnProps) {
  const [isOver, setIsOver] = useState(false);

  return (
    <section
      aria-label={`${column.label} column`}
      className={cn(
        'flex min-h-[260px] flex-col rounded-lg border bg-card p-3 transition-colors',
        isOver && 'border-foreground/50 bg-muted/60',
      )}
      onDragOver={(e) => {
        if (canEdit) {
          e.preventDefault();
          setIsOver(true);
        }
      }}
      onDragLeave={() => setIsOver(false)}
      onDrop={(e) => {
        setIsOver(false);
        const taskId = e.dataTransfer.getData('text/task-id');
        if (taskId) onDropStatus(taskId);
      }}
    >
      <div className="mb-3 flex items-center justify-between px-0.5">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-medium tracking-tight text-foreground">{column.label}</h3>
          <span className="rounded border bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            {tasks.length}
          </span>
        </div>
        {canEdit && (
          <CreateTaskDialog projectId={projectId} members={members} defaultStatus={column.id}>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label={`Add task to ${column.label}`}
            >
              <Plus className="h-4 w-4" />
            </Button>
          </CreateTaskDialog>
        )}
      </div>

      {isOver && (
        <div className="mb-2 rounded-md border border-dashed border-foreground/40 bg-background py-1.5 text-center font-mono text-[10px] uppercase tracking-wider text-foreground">
          Drop here
        </div>
      )}

      <div className="flex flex-1 flex-col gap-2">
        {tasks.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-md border border-dashed border-border/80 bg-background/40 px-3 py-8 text-center">
            <p className="font-mono text-[11px] text-muted-foreground">No tasks</p>
            {canEdit && (
              <p className="mt-1 text-[11px] text-muted-foreground/75">
                Drag a task here or click +
              </p>
            )}
          </div>
        ) : (
          tasks.map((t) => (
            <TaskCard
              key={t._id}
              task={t}
              onClick={() => onCardClick(t._id)}
              draggable={canEdit}
            />
          ))
        )}
      </div>
    </section>
  );
}

const TaskCard = memo(function TaskCard({
  task,
  onClick,
  draggable,
}: {
  task: Task;
  onClick: () => void;
  draggable: boolean;
}) {
  const presence = useTasks((s) => s.presence[task.project]?.[task._id]);
  const dueLabel = task.dueDate
    ? new Date(task.dueDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    : null;

  return (
    <button
      type="button"
      onClick={onClick}
      draggable={draggable}
      onDragStart={(e) => e.dataTransfer.setData('text/task-id', task._id)}
      className={cn(
        'group flex w-full flex-col gap-2.5 rounded-md border bg-background p-3 text-left transition-all duration-150 hover:border-foreground/35 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        draggable && 'cursor-grab active:cursor-grabbing',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="line-clamp-2 text-sm font-medium leading-snug text-foreground">
          {task.title}
        </p>
        <span
          className={cn(
            'shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider leading-none',
            PRIORITY_BADGE[task.priority],
          )}
        >
          {task.priority}
        </span>
      </div>

      {task.description && (
        <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
          {task.description}
        </p>
      )}

      {presence && presence.size > 0 && (
        <span className="inline-flex w-fit items-center gap-1.5 rounded border border-emerald-600/35 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
          {presence.size} editing
        </span>
      )}

      <TaskCallBadge taskId={task._id} />

      <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2 font-mono text-[10px] text-muted-foreground">
        <div className="flex items-center">
          {task.assignees.length === 0 ? (
            <span>Unassigned</span>
          ) : (
            <div className="flex items-center -space-x-1.5">
              {task.assignees.slice(0, 3).map((a, idx) => {
                const id = typeof a === 'string' ? `${a}-${idx}` : a._id;
                const name = typeof a === 'string' ? a : a.name;
                return (
                  <Avatar key={id} className="h-5 w-5 border border-background">
                    <AvatarFallback className="bg-muted font-mono text-[9px] font-medium text-foreground">
                      {initials(name)}
                    </AvatarFallback>
                  </Avatar>
                );
              })}
              {task.assignees.length > 3 && (
                <span className="flex h-5 w-5 items-center justify-center rounded-full border border-background bg-foreground font-mono text-[9px] font-medium text-background">
                  +{task.assignees.length - 3}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {dueLabel && (
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3 w-3" aria-hidden="true" />
              {dueLabel}
            </span>
          )}
          {task.attachments.length > 0 && (
            <span className="inline-flex items-center gap-1" title="Attachments">
              <Paperclip className="h-3 w-3" aria-hidden="true" />
              {task.attachments.length}
            </span>
          )}
          {(task.comments?.length ?? 0) > 0 && (
            <span className="inline-flex items-center gap-1" title="Comments">
              <MessageCircle className="h-3 w-3" aria-hidden="true" />
              {task.comments.length}
            </span>
          )}
        </div>
      </div>
    </button>
  );
});
