import { MessageSquare, Paperclip } from 'lucide-react';
import { cn } from '@/lib/utils';

interface MockTask {
  code: string;
  title: string;
  priority: 'critical' | 'high' | 'medium' | 'low';
  assignees: string[];
  comments?: number;
  attachments?: number;
  editingBy?: string;
}

const COLUMNS: { label: string; count: string; tasks: MockTask[] }[] = [
  {
    label: 'To do',
    count: '02',
    tasks: [
      {
        code: 'TSK-14',
        title: 'Define workspace invite permissions & role matrix',
        priority: 'medium',
        assignees: ['AR', 'MK'],
        comments: 3,
      },
      {
        code: 'TSK-19',
        title: 'Audit keyboard focus order across dialogs',
        priority: 'low',
        assignees: ['JL'],
        attachments: 1,
      },
    ],
  },
  {
    label: 'In progress',
    count: '02',
    tasks: [
      {
        code: 'TSK-08',
        title: 'Optimistic drag transitions & version conflict rollback',
        priority: 'critical',
        assignees: ['SK', 'AR'],
        comments: 6,
        attachments: 2,
        editingBy: 'Sarah editing',
      },
      {
        code: 'TSK-12',
        title: 'Project activity stream pagination & bell state',
        priority: 'high',
        assignees: ['MK'],
        comments: 2,
      },
    ],
  },
  {
    label: 'Review',
    count: '01',
    tasks: [
      {
        code: 'TSK-05',
        title: 'Signed attachment download URLs with progress hook',
        priority: 'high',
        assignees: ['JL', 'SK'],
        comments: 4,
        attachments: 3,
      },
    ],
  },
  {
    label: 'Completed',
    count: '02',
    tasks: [
      {
        code: 'TSK-02',
        title: 'Single-flight token refresh & room rejoin on reconnect',
        priority: 'medium',
        assignees: ['AR'],
        comments: 5,
      },
      {
        code: 'TSK-01',
        title: 'Initial project board & member onboarding',
        priority: 'low',
        assignees: ['MK'],
      },
    ],
  },
];

const PRIORITY_CLASS: Record<MockTask['priority'], string> = {
  critical: 'border-foreground bg-foreground text-background',
  high: 'border-foreground/50 bg-muted text-foreground',
  medium: 'border-border bg-background text-foreground',
  low: 'border-border/80 bg-background text-muted-foreground',
};

export function LandingKanbanMockup() {
  return (
    <div
      className="mx-auto w-full max-w-5xl overflow-hidden rounded-lg border bg-card text-left shadow-sm"
      aria-label="Taskora Kanban workspace preview"
    >
      {/* Editorial header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/30 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span className="h-2 w-2 rounded-full border border-foreground/30" />
            <span className="h-2 w-2 rounded-full border border-foreground/30" />
            <span className="h-2 w-2 rounded-full border border-foreground/30" />
          </div>
          <span className="h-3.5 w-px bg-border" aria-hidden="true" />
          <span className="font-mono text-[11px] tracking-wide text-muted-foreground">
            taskora / <span className="font-medium text-foreground">core-workspace</span>
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden items-center -space-x-1.5 sm:flex" aria-hidden="true">
            {['SK', 'AR', 'MK'].map((i) => (
              <span
                key={i}
                className="flex h-6 w-6 items-center justify-center rounded-full border border-background bg-muted font-mono text-[9px] font-medium text-foreground"
              >
                {i}
              </span>
            ))}
          </div>
          <span className="inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[10px] tracking-wider text-muted-foreground">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
            LIVE · 3 ONLINE
          </span>
        </div>
      </div>

      {/* Toolbar strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 font-mono text-[11px] text-muted-foreground">
        <div className="flex items-center gap-3">
          <span className="font-medium text-foreground">Board</span>
          <span className="text-border">|</span>
          <span>Filter: All priorities</span>
          <span className="hidden sm:inline text-border">|</span>
          <span className="hidden sm:inline">Sort: Recently updated</span>
        </div>
        <span className="rounded border bg-background px-2 py-0.5 text-[10px] text-foreground">
          + New task
        </span>
      </div>

      {/* 4-column board */}
      <div className="grid gap-3 bg-muted/20 p-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {COLUMNS.map((col) => (
          <div key={col.label} className="flex flex-col rounded-md border bg-background p-2.5">
            <div className="mb-2.5 flex items-center justify-between px-0.5">
              <span className="text-xs font-medium tracking-tight text-foreground">
                {col.label}
              </span>
              <span className="font-mono text-[10px] text-muted-foreground">{col.count}</span>
            </div>

            <div className="flex flex-col gap-2">
              {col.tasks.map((task) => (
                <div
                  key={task.code}
                  className={cn(
                    'rounded-md border bg-card p-3 transition-colors duration-150 hover:border-foreground/35',
                    task.editingBy && 'border-foreground/45',
                  )}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {task.code}
                    </span>
                    <span
                      className={cn(
                        'rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider leading-none',
                        PRIORITY_CLASS[task.priority],
                      )}
                    >
                      {task.priority}
                    </span>
                  </div>

                  <p className="text-xs font-medium leading-snug text-foreground">
                    {task.title}
                  </p>

                  {task.editingBy && (
                    <div className="mt-2 inline-flex items-center gap-1.5 rounded border border-emerald-600/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] text-emerald-700 dark:text-emerald-400">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                      {task.editingBy}
                    </div>
                  )}

                  <div className="mt-3 flex items-center justify-between border-t border-border/60 pt-2">
                    <div className="flex items-center -space-x-1">
                      {task.assignees.map((a) => (
                        <span
                          key={`${task.code}-${a}`}
                          className="flex h-5 w-5 items-center justify-center rounded-full border border-card bg-muted font-mono text-[9px] font-medium text-foreground"
                        >
                          {a}
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 font-mono text-[10px] text-muted-foreground">
                      {task.comments ? (
                        <span className="inline-flex items-center gap-0.5">
                          <MessageSquare className="h-2.5 w-2.5" aria-hidden="true" />
                          {task.comments}
                        </span>
                      ) : null}
                      {task.attachments ? (
                        <span className="inline-flex items-center gap-0.5">
                          <Paperclip className="h-2.5 w-2.5" aria-hidden="true" />
                          {task.attachments}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
