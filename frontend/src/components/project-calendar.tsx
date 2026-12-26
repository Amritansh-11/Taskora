'use client';

import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { apiRaw } from '@/lib/api';
import { useTasks } from '@/store/tasks';
import type { ProjectMember, Task } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { TaskDetailsDialog } from './task-details-dialog';
import { cn } from '@/lib/utils';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const PRIORITY_STYLE: Record<Task['priority'], string> = {
  low: 'border-border bg-background text-muted-foreground hover:border-foreground/40',
  medium: 'border-sky-500/40 bg-sky-500/10 text-sky-800 dark:text-sky-300',
  high: 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300',
  critical: 'border-destructive/50 bg-destructive/15 text-destructive',
};

const STATUS_DOT: Record<Task['status'], string> = {
  todo: 'bg-muted-foreground',
  in_progress: 'bg-sky-500',
  review: 'bg-amber-500',
  completed: 'bg-emerald-600 dark:bg-emerald-400',
};

function dateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function ProjectCalendar({
  projectId,
  sprintId,
  members,
  canEdit,
  canDelete,
}: {
  projectId: string;
  sprintId: string;
  members: ProjectMember[];
  canEdit: boolean;
  canDelete: boolean;
}) {
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [monthTasks, setMonthTasks] = useState<Task[] | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const upsert = useTasks((s) => s.upsert);
  const tasksMap = useTasks((s) => s.byProject[projectId]);

  const year = cursor.getFullYear();
  const month = cursor.getMonth();

  const { gridStart, gridEnd, days } = useMemo(() => {
    const firstOfMonth = new Date(year, month, 1);
    const lastOfMonth = new Date(year, month + 1, 0);

    const start = new Date(firstOfMonth);
    start.setDate(firstOfMonth.getDate() - firstOfMonth.getDay());
    start.setHours(0, 0, 0, 0);

    const end = new Date(lastOfMonth);
    end.setDate(lastOfMonth.getDate() + (6 - lastOfMonth.getDay()));
    end.setHours(23, 59, 59, 999);

    const list: Date[] = [];
    const cur = new Date(start);
    while (cur <= end) {
      list.push(new Date(cur));
      cur.setDate(cur.getDate() + 1);
    }

    return { gridStart: start, gridEnd: end, days: list };
  }, [year, month]);

  useEffect(() => {
    let alive = true;
    setMonthTasks(null);
    (async () => {
      const qs = new URLSearchParams();
      qs.set('dueFrom', gridStart.toISOString());
      qs.set('dueTo', gridEnd.toISOString());
      if (sprintId !== 'all') qs.set('sprintId', sprintId);
      qs.set('sort', 'dueDate');
      qs.set('limit', '100');

      const res = await apiRaw<Task[]>(`/api/projects/${projectId}/tasks?${qs.toString()}`);
      if (!alive) return;
      setMonthTasks(res.data);
      for (const t of res.data) {
        upsert(projectId, t);
      }
    })().catch(() => alive && setMonthTasks([]));

    return () => {
      alive = false;
    };
  }, [projectId, sprintId, gridStart, gridEnd, upsert]);

  const tasksByDay = useMemo(() => {
    const map = new Map<string, Task[]>();
    const source = monthTasks ?? [];
    for (const base of source) {
      const live = tasksMap?.[base._id] ?? base;
      if (!live.dueDate) continue;
      if (sprintId !== 'all' && live.sprintId !== sprintId) continue;
      const key = dateKey(new Date(live.dueDate));
      const arr = map.get(key) ?? [];
      arr.push(live);
      map.set(key, arr);
    }
    return map;
  }, [monthTasks, tasksMap, sprintId]);

  const todayKey = dateKey(new Date());
  const monthLabel = cursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3">
        <h2 className="font-serif text-xl font-normal tracking-tight text-foreground">
          {monthLabel}
        </h2>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setCursor(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}
            className="h-8 rounded-md font-mono text-xs"
          >
            Today
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => setCursor(new Date(year, month - 1, 1))}
            aria-label="Previous month"
            className="h-8 w-8 rounded-md"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => setCursor(new Date(year, month + 1, 1))}
            aria-label="Next month"
            className="h-8 w-8 rounded-md"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {monthTasks === null ? (
        <Skeleton className="h-[520px] w-full rounded-lg" />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <div className="min-w-[680px]">
            <div className="grid grid-cols-7 border-b bg-muted/40">
              {WEEKDAYS.map((day) => (
                <div
                  key={day}
                  className="border-r px-3 py-2 font-mono text-[10px] uppercase tracking-wider text-muted-foreground last:border-r-0"
                >
                  {day}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7">
              {days.map((day) => {
                const key = dateKey(day);
                const isCurrentMonth = day.getMonth() === month;
                const isToday = key === todayKey;
                const dayTasks = tasksByDay.get(key) ?? [];

                return (
                  <div
                    key={key}
                    className={cn(
                      'min-h-[112px] border-b border-r p-2 [&:nth-child(7n)]:border-r-0',
                      !isCurrentMonth && 'bg-muted/20 text-muted-foreground/60',
                    )}
                  >
                    <div className="mb-1.5 flex items-center justify-between">
                      <span
                        className={cn(
                          'inline-flex h-6 w-6 items-center justify-center rounded-full font-mono text-xs',
                          isToday
                            ? 'bg-foreground font-semibold text-background'
                            : isCurrentMonth
                              ? 'text-foreground'
                              : 'text-muted-foreground/60',
                        )}
                      >
                        {day.getDate()}
                      </span>
                      {dayTasks.length > 0 && (
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {dayTasks.length}
                        </span>
                      )}
                    </div>

                    <div className="space-y-1">
                      {dayTasks.map((task) => (
                        <button
                          key={task._id}
                          type="button"
                          onClick={() => setSelectedTaskId(task._id)}
                          title={`${task.title} (${task.status.replace('_', ' ')} · ${task.priority})`}
                          className={cn(
                            'flex w-full items-center gap-1.5 rounded border px-1.5 py-1 text-left text-[11px] leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            PRIORITY_STYLE[task.priority],
                          )}
                        >
                          <span
                            className={cn('h-1.5 w-1.5 shrink-0 rounded-full', STATUS_DOT[task.status])}
                            aria-hidden="true"
                          />
                          <span className="truncate font-medium">{task.title}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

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
