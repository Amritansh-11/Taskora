'use client';

import { memo, useMemo, useState } from 'react';
import { Calendar, MessageCircle, Paperclip, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { useTasks } from '@/store/tasks';
import type { ProjectMember, Task, TaskStatus } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { TaskDetailsDialog } from './task-details-dialog';
import { CreateTaskDialog } from './create-task-dialog';
import { cn, initials } from '@/lib/utils';

const COLUMNS: { id: TaskStatus; label: string; headerBg: string }[] = [
  { id: 'todo', label: 'To do', headerBg: 'bg-[#a5d8ff]' },
  { id: 'in_progress', label: 'In progress', headerBg: 'bg-[#ffec99]' },
  { id: 'review', label: 'Review', headerBg: 'bg-[#d0bfff]' },
  { id: 'completed', label: 'Completed', headerBg: 'bg-[#b2f2bb]' },
];

const PRIORITY_STRIP: Record<Task['priority'], string> = {
  low: 'bg-[#a5d8ff]',
  medium: 'bg-[#ffec99]',
  high: 'bg-[#ffc9c9]',
  critical: 'bg-[#d0bfff]',
};

const PRIORITY_PILL: Record<Task['priority'], string> = {
  low: 'bg-[#a5d8ff] text-[#1e1e1e]',
  medium: 'bg-[#ffec99] text-[#1e1e1e]',
  high: 'bg-[#ffc9c9] text-[#1e1e1e]',
  critical: 'bg-[#d0bfff] text-[#1e1e1e]',
};

const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: 'To do',
  in_progress: 'In progress',
  review: 'Review',
  completed: 'Completed',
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
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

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
  column: { id: TaskStatus; label: string; headerBg: string };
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
        'sketch-dashed flex min-h-[280px] flex-col bg-card/55 p-3 transition-colors',
        isOver && 'border-[#6965db] bg-[#d0bfff]/30 ring-2 ring-[#6965db]',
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
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3
            className={cn(
              'sketch-pill px-3 py-0.5 font-hand text-xl font-bold text-[#1e1e1e]',
              column.headerBg,
            )}
          >
            {column.label}
          </h3>
          <span className="sketch-pill bg-card px-2 py-0.5 text-xs font-bold text-foreground">
            {tasks.length}
          </span>
        </div>
        {canEdit && (
          <CreateTaskDialog projectId={projectId} members={members} defaultStatus={column.id}>
            <Button
              size="icon"
              variant="outline"
              className="h-7 w-7 bg-card text-foreground"
              aria-label={`Add task to ${column.label}`}
            >
              <Plus className="h-4 w-4" />
            </Button>
          </CreateTaskDialog>
        )}
      </div>

      {isOver && (
        <div className="mb-2.5 rounded-lg border-2 border-dashed border-[#6965db] bg-[#6965db]/10 py-2 text-center text-xs font-bold text-[#6965db]">
          Drop note here
        </div>
      )}

      <div className="flex flex-1 flex-col gap-3">
        {tasks.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-xl border-2 border-dashed border-[var(--sketch-stroke)]/25 px-3 py-8 text-center">
            <svg
              width="36"
              height="36"
              viewBox="0 0 36 36"
              fill="none"
              className="mb-2 text-muted-foreground"
              aria-hidden="true"
            >
              <rect
                x="6"
                y="6"
                width="24"
                height="24"
                rx="4"
                stroke="currentColor"
                strokeWidth="2"
                strokeDasharray="3 3"
              />
              <path
                d="M12 18H24M18 12V24"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            <p className="font-hand text-lg font-bold text-muted-foreground">No notes yet</p>
            {canEdit && (
              <p className="text-[11px] font-medium text-muted-foreground">
                Drag a card or tap +
              </p>
            )}
          </div>
        ) : (
          tasks.map((t, index) => (
            <TaskCard
              key={t._id}
              task={t}
              index={index}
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
  index,
  onClick,
  draggable,
}: {
  task: Task;
  index: number;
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
        'sketch-card group flex w-full flex-col gap-2.5 bg-card p-3.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6965db]',
        index % 2 === 0 ? 'sticky-hover' : 'sticky-hover-alt',
        draggable && 'cursor-grab active:cursor-grabbing',
      )}
    >
      {/* Priority color strip */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className={cn(
              'h-2.5 w-10 rounded-full border border-[#1e1e1e]',
              PRIORITY_STRIP[task.priority],
            )}
          />
          <span
            className={cn(
              'rounded-full border border-[#1e1e1e] px-2 py-0.5 text-[10px] font-bold capitalize leading-none',
              PRIORITY_PILL[task.priority],
            )}
          >
            {task.priority}
          </span>
        </div>

        <span className="text-[10px] font-bold text-muted-foreground">
          {STATUS_LABEL[task.status]}
        </span>
      </div>

      <p className="line-clamp-2 text-sm font-bold leading-snug text-foreground">
        {task.title}
      </p>

      {task.description && (
        <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
          {task.description}
        </p>
      )}

      {presence && presence.size > 0 && (
        <div className="sketch-pill inline-flex w-fit items-center gap-1.5 bg-[#b2f2bb] px-2 py-0.5 text-[10px] font-bold text-[#1e1e1e]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#1e1e1e] animate-pulse" />
          {presence.size} editing live
        </div>
      )}

      <div className="flex items-center justify-between gap-2 border-t border-dashed border-[var(--sketch-stroke)]/25 pt-2 text-[11px] font-semibold text-muted-foreground">
        <div className="flex items-center">
          {task.assignees.length === 0 ? (
            <span className="text-[11px]">Unassigned</span>
          ) : (
            <div className="flex items-center -space-x-1.5">
              {task.assignees.slice(0, 3).map((a, idx) => {
                const id = typeof a === 'string' ? `${a}-${idx}` : a._id;
                const name = typeof a === 'string' ? a : a.name;
                return (
                  <Avatar key={id} className="h-6 w-6 border-[1.5px] border-[var(--sketch-stroke)]">
                    <AvatarFallback className="bg-[#ffec99] text-[9px] font-bold text-[#1e1e1e]">
                      {initials(name)}
                    </AvatarFallback>
                  </Avatar>
                );
              })}
              {task.assignees.length > 3 && (
                <span className="flex h-6 w-6 items-center justify-center rounded-full border-[1.5px] border-[var(--sketch-stroke)] bg-[#a5d8ff] text-[9px] font-bold text-[#1e1e1e]">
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
