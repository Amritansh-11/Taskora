'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { use, useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, Eye, ShieldAlert } from 'lucide-react';
import { api, type ApiError } from '@/lib/api';
import type { Project, Role } from '@/lib/types';
import { useAuth } from '@/store/auth';
import { useTheme } from '@/components/providers/theme-provider';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useWhiteboardSync } from '@/components/whiteboard/use-whiteboard-sync';
import type {
  WhiteboardElementPayload,
  WhiteboardParticipant,
  WhiteboardPointerPayload,
} from '@/components/whiteboard/types';

const WhiteboardCanvas = dynamic(
  () => import('@/components/whiteboard/whiteboard-canvas').then((m) => m.WhiteboardCanvas),
  { ssr: false },
);

export default function ProjectWhiteboardPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = use(params);
  const me = useAuth((s) => s.user);
  const { resolvedTheme } = useTheme();

  const [project, setProject] = useState<Project | null>(null);
  const [loadError, setLoadError] = useState<{ status?: number; message: string } | null>(null);

  const syncHandlersRef = useRef<{
    onInit: (elements: WhiteboardElementPayload[], users: WhiteboardParticipant[]) => void;
    onRemoteUpdate: (elements: WhiteboardElementPayload[]) => void;
    onRemotePointer: (pointer: WhiteboardPointerPayload) => void;
    onUserLeft: (userId: string) => void;
  }>({
    onInit: () => {},
    onRemoteUpdate: () => {},
    onRemotePointer: () => {},
    onUserLeft: () => {},
  });

  const registerSyncHandlers = useCallback((handlers: typeof syncHandlersRef.current) => {
    syncHandlersRef.current = handlers;
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const p = await api<Project>(`/api/projects/${projectId}`);
        if (alive) {
          setProject(p);
          setLoadError(null);
        }
      } catch (err) {
        if (!alive) return;
        const apiErr = err as ApiError;
        setLoadError({
          status: apiErr.status,
          message:
            apiErr.status === 403
              ? 'You are not a member of this project.'
              : apiErr.message || 'Unable to load project whiteboard.',
        });
      }
    })();
    return () => {
      alive = false;
    };
  }, [projectId]);

  const myRole: Role | undefined =
    project && me
      ? typeof project.owner === 'string'
        ? undefined
        : project.owner._id === me._id
          ? 'admin'
          : project.members.find((m) => m.user._id === me._id)?.role
      : undefined;

  const { participants, serverViewOnly, status, error, sendUpdate, sendPointer } =
    useWhiteboardSync({
      projectId,
      enabled: Boolean(project) && !loadError,
      onInit: (elements, users) => syncHandlersRef.current.onInit(elements, users),
      onRemoteUpdate: (elements) => syncHandlersRef.current.onRemoteUpdate(elements),
      onRemotePointer: (pointer) => syncHandlersRef.current.onRemotePointer(pointer),
      onUserLeft: (userId) => syncHandlersRef.current.onUserLeft(userId),
    });

  if (loadError) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <div
          role="alert"
          className="w-full max-w-md rounded-lg border bg-card p-6 text-center shadow-sm"
        >
          <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-md border bg-muted text-destructive">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="font-serif text-2xl font-normal tracking-tight text-foreground">
            {loadError.status === 403 ? 'Access denied' : 'Whiteboard unavailable'}
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">{loadError.message}</p>
          <Button variant="outline" size="sm" asChild className="mt-5 rounded-md font-mono text-xs">
            <Link href="/dashboard">Back to dashboard</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-16 w-full rounded-lg" />
        <Skeleton className="h-[560px] w-full rounded-lg" />
      </div>
    );
  }

  const viewOnly = myRole === 'viewer' || serverViewOnly;

  return (
    <div className="space-y-4">
      <section className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <Button
            variant="ghost"
            size="sm"
            asChild
            className="h-8 rounded-md px-2.5 font-mono text-xs text-muted-foreground hover:text-foreground"
          >
            <Link href={`/projects/${projectId}`}>
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
              Board
            </Link>
          </Button>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate font-serif text-xl font-normal tracking-tight text-foreground sm:text-2xl">
                {project.name} — Whiteboard
              </h1>
              {viewOnly && (
                <span className="inline-flex items-center gap-1 rounded border bg-muted px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  <Eye className="h-3 w-3" aria-hidden="true" />
                  View only
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex items-center gap-1.5 rounded-md border bg-background px-2.5 py-1 font-mono text-[11px] text-muted-foreground"
            aria-label="People currently on this whiteboard"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                status === 'connected'
                  ? 'bg-emerald-600 dark:bg-emerald-400'
                  : 'bg-amber-500'
              }`}
            />
            <span className="text-foreground">
              {status === 'connected' ? 'Live' : status === 'connecting' ? 'Syncing…' : 'Offline'}
            </span>
            <span className="text-border">|</span>
            {participants.length === 0 ? (
              <span>Only you</span>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                {participants.map((u) => (
                  <span
                    key={u.userId}
                    className="inline-flex items-center gap-1 rounded border bg-muted/60 px-1.5 py-0.5 text-[10px] text-foreground"
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: u.color }}
                      aria-hidden="true"
                    />
                    {u.userId === me?._id ? `${u.name} (you)` : u.name}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs text-destructive"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error.message}</span>
        </div>
      )}

      <div className="h-[calc(100vh-14rem)] min-h-[540px] w-full overflow-hidden rounded-lg border bg-card shadow-sm">
        <WhiteboardCanvas
          theme={resolvedTheme}
          viewOnly={viewOnly}
          currentUserId={me?._id ?? ''}
          participants={participants}
          sendUpdate={sendUpdate}
          sendPointer={sendPointer}
          registerSyncHandlers={registerSyncHandlers}
        />
      </div>
    </div>
  );
}
