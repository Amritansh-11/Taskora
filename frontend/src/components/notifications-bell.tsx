'use client';

import { Bell, Video } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { usePathname, useRouter } from 'next/navigation';
import { api, apiRaw } from '@/lib/api';
import { useNotifications } from '@/store/notifications';
import { useAuth } from '@/store/auth';
import type { Activity } from '@/lib/types';
import { ACTION_LABEL } from '../lib/activity-labels';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export function NotificationsBell() {
  const items = useNotifications((s) => s.items);
  const unread = useNotifications((s) => s.unread);
  const setAll = useNotifications((s) => s.setAll);
  const markAllRead = useNotifications((s) => s.markAllRead);
  const hydrated = useAuth((s) => s.hydrated);
  const user = useAuth((s) => s.user);
  const pathname = usePathname();
  const router = useRouter();

  const [activity, setActivity] = useState<Activity[]>([]);
  const [activityCount, setActivityCount] = useState(0);

  const projectId = pathname.match(/\/projects\/([^/]+)/)?.[1] ?? null;
  const prevCountRef = useRef(0);
  const isFirstLoad = useRef(true);

  useEffect(() => {
    if (!hydrated || !user) return;
    (async () => {
      try {
        const res = await apiRaw<any[]>('/api/notifications?limit=30');
        setAll(Array.isArray(res.data) ? res.data : [], res.meta?.unread ?? 0);
      } catch {}
    })();
  }, [hydrated, user, setAll]);

  useEffect(() => {
    if (!projectId) {
      setActivity([]);
      setActivityCount(0);
      prevCountRef.current = 0;
      isFirstLoad.current = true;
      return;
    }

    const fetchActivity = async () => {
      try {
        const res = await apiRaw<Activity[]>(`/api/projects/${projectId}/activity?limit=20`);
        const newItems = res.data;
        setActivity(newItems);

        if (isFirstLoad.current) {
          prevCountRef.current = newItems.length;
          isFirstLoad.current = false;
        } else {
          const added = newItems.length - prevCountRef.current;
          if (added > 0) {
            setActivityCount((c) => c + added);
            prevCountRef.current = newItems.length;
          }
        }
      } catch {}
    };

    fetchActivity();
    const interval = setInterval(fetchActivity, 10_000);
    return () => clearInterval(interval);
  }, [projectId]);

  const totalUnread = projectId ? activityCount : unread;

  const handleOpenChange = async (open: boolean) => {
    if (open) {
      setActivityCount(0);
      if (unread > 0) {
        await api('/api/notifications/mark-read', { method: 'POST', body: { ids: [] } }).catch(() => null);
        markAllRead();
      }
    }
  };

  return (
    <DropdownMenu onOpenChange={handleOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={totalUnread > 0 ? `Notifications (${totalUnread} unread)` : 'Notifications'}
          className="relative h-8 w-8 rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <Bell className="h-4 w-4" />
          {totalUnread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 font-mono text-[9px] font-semibold leading-none text-destructive-foreground">
              {totalUnread > 99 ? '99+' : totalUnread}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-80 overflow-hidden rounded-lg border bg-popover p-0 shadow-md">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="text-xs font-semibold tracking-tight text-foreground">
            {projectId ? 'Activity' : 'Notifications'}
          </p>
          {totalUnread > 0 && (
            <span className="rounded border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-destructive">
              {totalUnread} new
            </span>
          )}
        </div>

        {projectId ? (
          <div className="max-h-[340px] overflow-y-auto">
            {activity.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-xs font-medium text-muted-foreground">No activity yet</p>
                <p className="mt-1 text-[11px] text-muted-foreground/75">Actions will appear here.</p>
              </div>
            ) : (
              activity.map((a, i) => {
                const actorName = typeof a.actor === 'string' ? 'Someone' : a.actor.name;
                const callTaskId = a.action === 'call_started' ? a.target?.id : undefined;
                return (
                  <DropdownMenuItem
                    key={a._id}
                    onClick={
                      callTaskId
                        ? () => router.push(`/projects/${a.project}?task=${encodeURIComponent(callTaskId)}`)
                        : undefined
                    }
                    className={`flex flex-col items-start gap-0.5 rounded-none px-4 py-3 focus:bg-muted/60 ${
                      callTaskId ? 'cursor-pointer' : 'cursor-default'
                    } ${i !== 0 ? 'border-t border-border/60' : ''}`}
                  >
                    <span className="flex items-center gap-1.5 text-xs leading-snug text-foreground">
                      {callTaskId && <Video className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                      <span>
                        <span className="font-medium">{actorName}</span>{' '}
                        <span className="text-muted-foreground">{ACTION_LABEL[a.action] ?? a.action}</span>
                      </span>
                    </span>
                    <span className="font-mono text-[10px] text-muted-foreground/80">
                      {formatDistanceToNow(new Date(a.createdAt), { addSuffix: true })}
                    </span>
                  </DropdownMenuItem>
                );
              })
            )}
          </div>
        ) : (
          <div className="max-h-[340px] overflow-y-auto">
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-xs font-medium text-muted-foreground">All caught up</p>
                <p className="mt-1 text-[11px] text-muted-foreground/75">No notifications yet.</p>
              </div>
            ) : (
              items.slice(0, 15).map((n, i) => {
                const isCallNotification = n.kind === 'call_started' && Boolean(n.project && n.task);
                const isInviteNotification = n.kind === 'project.invited';
                const onSelect = isCallNotification
                  ? () =>
                      router.push(
                        `/projects/${n.project}?task=${encodeURIComponent(n.task!)}`,
                      )
                  : isInviteNotification
                    ? () => router.push('/dashboard')
                    : undefined;
                return (
                  <DropdownMenuItem
                    key={n._id}
                    onClick={onSelect}
                    className={`flex flex-col items-start gap-0.5 rounded-none px-4 py-3 focus:bg-muted/60 ${
                      onSelect ? 'cursor-pointer' : 'cursor-default'
                    } ${i !== 0 ? 'border-t border-border/60' : ''}`}
                  >
                    <span className="flex items-start gap-1.5 text-xs leading-snug text-foreground">
                      {isCallNotification && (
                        <Video className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>{n.message}</span>
                    </span>
                    <span className="font-mono text-[10px] text-muted-foreground/80">
                      {formatDistanceToNow(new Date(n.createdAt), { addSuffix: true })}
                    </span>
                  </DropdownMenuItem>
                );
              })
            )}
          </div>
        )}

        <DropdownMenuSeparator className="m-0" />
        <div className="flex items-center gap-2 bg-muted/30 px-4 py-2 font-mono text-[10px] text-muted-foreground">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
          <span>Live — updates appear instantly</span>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
