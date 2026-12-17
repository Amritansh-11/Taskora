'use client';

import { Bell } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { usePathname } from 'next/navigation';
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

  const [activity, setActivity] = useState<Activity[]>([]);
  const [activityCount, setActivityCount] = useState(0);

  const projectId = pathname.match(/\/projects\/([^/]+)/)?.[1] ?? null;
  const prevCountRef = useRef(0);
  const isFirstLoad = useRef(true);

  useEffect(() => {
    if (!hydrated || !user) return;
    (async () => {
      try {
        const res = await api<any>('/api/notifications?limit=30');
        setAll(Array.isArray(res) ? res : res?.data ?? [], 0);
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
          variant="outline"
          size="icon"
          aria-label={totalUnread > 0 ? `Notifications (${totalUnread} unread)` : 'Notifications'}
          className="relative h-8 w-8 bg-card text-foreground"
        >
          <Bell className="h-4 w-4" />
          {totalUnread > 0 && (
            <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full border border-[#1e1e1e] bg-[#ffc9c9] px-1 text-[10px] font-bold leading-none text-[#1e1e1e]">
              {totalUnread > 99 ? '99+' : totalUnread}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b-2 border-[var(--sketch-stroke)]/20 px-4 py-3">
          <p className="font-hand text-xl font-bold text-foreground">
            {projectId ? 'Activity' : 'Notifications'}
          </p>
          {totalUnread > 0 && (
            <span className="sketch-pill bg-[#ffc9c9] px-2 py-0.5 text-[10px] font-bold text-[#1e1e1e]">
              {totalUnread} new
            </span>
          )}
        </div>

        {projectId ? (
          <div className="max-h-[340px] overflow-y-auto">
            {activity.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-sm font-semibold text-muted-foreground">No activity yet</p>
                <p className="mt-1 text-xs text-muted-foreground">Actions will appear here.</p>
              </div>
            ) : (
              activity.map((a, i) => {
                const actorName = typeof a.actor === 'string' ? 'Someone' : a.actor.name;
                return (
                  <DropdownMenuItem
                    key={a._id}
                    className={`flex cursor-default flex-col items-start gap-0.5 rounded-none px-4 py-3 ${
                      i !== 0 ? 'border-t border-[var(--sketch-stroke)]/15' : ''
                    }`}
                  >
                    <span className="text-xs leading-snug text-foreground">
                      <span className="font-bold">{actorName}</span>{' '}
                      <span className="text-muted-foreground">{ACTION_LABEL[a.action] ?? a.action}</span>
                    </span>
                    <span className="text-[11px] text-muted-foreground">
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
                <p className="text-sm font-semibold text-muted-foreground">All caught up!</p>
                <p className="mt-1 text-xs text-muted-foreground">No notifications yet.</p>
              </div>
            ) : (
              items.slice(0, 15).map((n, i) => (
                <DropdownMenuItem
                  key={n._id}
                  className={`flex cursor-default flex-col items-start gap-0.5 rounded-none px-4 py-3 ${
                    i !== 0 ? 'border-t border-[var(--sketch-stroke)]/15' : ''
                  }`}
                >
                  <span className="text-xs leading-snug text-foreground">{n.message}</span>
                  <span className="text-[11px] text-muted-foreground">
                    {formatDistanceToNow(new Date(n.createdAt), { addSuffix: true })}
                  </span>
                </DropdownMenuItem>
              ))
            )}
          </div>
        )}

        <DropdownMenuSeparator className="m-0" />
        <div className="flex items-center gap-2 bg-[#b2f2bb]/50 px-4 py-2 text-[11px] font-semibold text-foreground">
          <span className="h-2 w-2 rounded-full bg-[#2b8a3e]" />
          <span>Live — updates appear instantly</span>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
