'use client';

import { PhoneCall } from 'lucide-react';
import { useTaskCallPresence } from './use-task-call-presence';

export function TaskCallBadge({ taskId }: { taskId: string }) {
  const { count } = useTaskCallPresence(taskId);

  if (count <= 0) return null;

  return (
    <span
      className="inline-flex w-fit items-center gap-1.5 rounded border border-foreground/30 bg-muted/80 px-1.5 py-0.5 font-mono text-[10px] text-foreground"
      aria-label={`${count} in call`}
    >
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-foreground" aria-hidden="true" />
      <PhoneCall className="h-2.5 w-2.5" aria-hidden="true" />
      {count} in call
    </span>
  );
}
