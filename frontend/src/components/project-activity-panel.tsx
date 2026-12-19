'use client';

import { useEffect, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { apiRaw } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { Activity } from '@/lib/types';
import { ACTION_LABEL } from '../lib/activity-labels';

export function ProjectActivityPanel({ projectId }: { projectId: string }) {
  const [items, setItems] = useState<Activity[] | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const res = await apiRaw<Activity[]>(`/api/projects/${projectId}/activity?limit=20`);
      if (alive) setItems(res.data);
    })().catch(() => alive && setItems([]));
    return () => {
      alive = false;
    };
  }, [projectId]);

  return (
    <Card className="rounded-lg border bg-card shadow-sm">
      <CardHeader className="border-b px-4 py-3">
        <CardTitle className="text-sm font-semibold tracking-tight">Activity</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 p-4">
        {items === null ? (
          Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-10 w-full rounded-md" />)
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">No activity yet.</p>
        ) : (
          items.map((a) => {
            const actorName = typeof a.actor === 'string' ? 'Someone' : a.actor.name;
            return (
              <div key={a._id} className="border-b border-border/50 pb-2.5 text-sm last:border-b-0 last:pb-0">
                <span className="font-medium text-foreground">{actorName}</span>{' '}
                <span className="text-muted-foreground">
                  {ACTION_LABEL[a.action] ?? a.action}
                </span>
                <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                  {formatDistanceToNow(new Date(a.createdAt), { addSuffix: true })}
                </p>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
