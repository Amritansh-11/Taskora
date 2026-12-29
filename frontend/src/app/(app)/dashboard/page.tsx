'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Archive, ArrowUpRight, Clock, FolderKanban, Plus, Users } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { apiRaw } from '@/lib/api';
import { getSocket } from '@/lib/socket';
import { useAuth } from '@/store/auth';
import type { PendingInvitation, Project } from '@/lib/types';
import { CreateProjectDialog } from '@/components/create-project-dialog';
import { PendingInvitationsSection } from '@/components/pending-invitations-section';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn, initials } from '@/lib/utils';

type Tab = 'active' | 'archived';
type Member =
  | string
  | { user?: { name?: string; email?: string; _id?: string }; name?: string; email?: string; _id?: string };

function getMemberLabel(member: Member) {
  if (typeof member === 'string') return member;
  return member.user?.name ?? member.user?.email ?? member.name ?? member.email ?? 'U';
}

export default function DashboardPage() {
  const accessToken = useAuth((s) => s.accessToken);
  const [items, setItems] = useState<Project[] | null>(null);
  const [invitations, setInvitations] = useState<PendingInvitation[] | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [inviteRefreshKey, setInviteRefreshKey] = useState(0);
  const [tab, setTab] = useState<Tab>('active');

  useEffect(() => {
    let alive = true;
    setItems(null);

    (async () => {
      const res = await apiRaw<Project[]>(`/api/projects?status=${tab}`);
      if (alive) setItems(res.data);
    })().catch(() => alive && setItems([]));

    return () => {
      alive = false;
    };
  }, [refreshKey, tab]);

  useEffect(() => {
    let alive = true;

    (async () => {
      const res = await apiRaw<PendingInvitation[]>('/api/projects/invitations/pending');
      if (alive) setInvitations(res.data);
    })().catch(() => alive && setInvitations([]));

    return () => {
      alive = false;
    };
  }, [inviteRefreshKey]);

  useEffect(() => {
    if (!accessToken) return;
    let socket: ReturnType<typeof getSocket> | null = null;
    try {
      socket = getSocket();
    } catch {
      return;
    }

    const onInvited = () => setInviteRefreshKey((k) => k + 1);
    socket.on('project:invited', onInvited);
    socket.on('connect', onInvited);
    return () => {
      socket?.off('project:invited', onInvited);
      socket?.off('connect', onInvited);
    };
  }, [accessToken]);

  const stats = useMemo(() => {
    const projects = items ?? [];
    const totalMembers = new Set(
      projects.flatMap((p) =>
        p.members.map((m: any) => m.user?._id ?? m.user ?? m._id ?? m.email),
      ),
    ).size;

    const lastUpdated = projects.length
      ? formatDistanceToNow(
          new Date(Math.max(...projects.map((p) => new Date(p.updatedAt).getTime()))),
          { addSuffix: true },
        )
      : 'No activity yet';

    return {
      projects: projects.length,
      members: totalMembers,
      updated: lastUpdated,
    };
  }, [items]);

  return (
    <div className="animate-enter space-y-8">
      {/* Workspace header */}
      <section className="rounded-lg border bg-card p-6 shadow-sm">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
              Project workspace
            </p>

            <h1 className="mt-2 font-serif text-3xl font-normal tracking-tight text-foreground sm:text-4xl">
              Manage your team&apos;s work in one place
            </h1>

            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              Track active projects, review team progress, and jump back into the boards that need your attention.
            </p>
          </div>

          {tab === 'active' && (
            <CreateProjectDialog onCreated={() => setRefreshKey((k) => k + 1)}>
              <Button className="shrink-0 rounded-md font-mono text-xs tracking-wide transition-transform active:scale-[0.98]">
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                Create project
              </Button>
            </CreateProjectDialog>
          )}
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <StatCard
            icon={FolderKanban}
            label={tab === 'active' ? 'Active projects' : 'Archived projects'}
            value={items === null ? '—' : stats.projects}
          />
          <StatCard
            icon={Users}
            label="Collaborators"
            value={items === null ? '—' : stats.members}
          />
          <StatCard
            icon={Clock}
            label="Last updated"
            value={items === null ? '—' : stats.updated}
          />
        </div>
      </section>

      {/* Pending invitations */}
      <PendingInvitationsSection
        invitations={invitations}
        onAccepted={(invitationId) => {
          setInvitations((prev) => (prev ? prev.filter((inv) => inv._id !== invitationId) : []));
          setTab('active');
          setRefreshKey((k) => k + 1);
          setInviteRefreshKey((k) => k + 1);
        }}
        onDeclined={(invitationId) => {
          setInvitations((prev) => (prev ? prev.filter((inv) => inv._id !== invitationId) : []));
          setInviteRefreshKey((k) => k + 1);
        }}
      />

      {/* Filter header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            {tab === 'active' ? 'Active projects' : 'Archived projects'}
          </h2>
          <p className="text-sm text-muted-foreground">
            {tab === 'active'
              ? 'Projects your team is currently working on.'
              : 'Projects moved out of your active workspace.'}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Project status filter"
          className="inline-flex w-fit rounded-md border bg-muted/50 p-1"
        >
          {(['active', 'archived'] as Tab[]).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={cn(
                'rounded px-3.5 py-1.5 font-mono text-xs capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                tab === t
                  ? 'bg-card font-medium text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Project list */}
      {items === null ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex h-44 flex-col rounded-lg border bg-card p-5">
              <div className="flex items-start justify-between">
                <div className="space-y-2">
                  <Skeleton className="h-5 w-40" />
                  <Skeleton className="h-3 w-24" />
                </div>
                <Skeleton className="h-5 w-16 rounded" />
              </div>
              <Skeleton className="mt-5 h-3.5 w-full" />
              <Skeleton className="mt-2 h-3.5 w-3/4" />
              <div className="mt-auto flex items-center justify-between pt-4">
                <div className="flex -space-x-2">
                  <Skeleton className="h-7 w-7 rounded-full" />
                  <Skeleton className="h-7 w-7 rounded-full" />
                </div>
                <Skeleton className="h-3.5 w-12" />
              </div>
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center rounded-lg border border-dashed bg-card/70 px-8 py-14 text-center">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-md border bg-muted/60 text-muted-foreground">
            {tab === 'active' ? (
              <FolderKanban className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Archive className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <h3 className="text-base font-semibold tracking-tight text-foreground">
            {tab === 'active' ? 'No active projects yet' : 'No archived projects yet'}
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-muted-foreground">
            {tab === 'active'
              ? 'Create your first project and start organizing tasks, members, files, and discussions.'
              : 'When you archive a project, it will appear here for future reference.'}
          </p>
          {tab === 'active' && (
            <CreateProjectDialog onCreated={() => setRefreshKey((k) => k + 1)}>
              <Button className="mt-6 rounded-md font-mono text-xs tracking-wide transition-transform active:scale-[0.98]">
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                Create project
              </Button>
            </CreateProjectDialog>
          )}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((p) => {
            const members = p.members as unknown as Member[];
            const visible = members.slice(0, 4);
            const overflow = members.length - 4;

            return (
              <Link
                key={p._id}
                href={`/projects/${p._id}`}
                className="group flex min-h-44 flex-col rounded-lg border bg-card p-5 transition-all duration-150 hover:-translate-y-0.5 hover:border-foreground/35 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-semibold tracking-tight text-foreground">
                      {p.name}
                    </h3>
                    <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                      Updated {formatDistanceToNow(new Date(p.updatedAt), { addSuffix: true })}
                    </p>
                  </div>

                  <span
                    className={cn(
                      'shrink-0 rounded border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider',
                      p.status === 'active'
                        ? 'border-foreground/20 bg-muted/60 text-foreground'
                        : 'border-border bg-background text-muted-foreground',
                    )}
                  >
                    {p.status}
                  </span>
                </div>

                <p className="mt-3.5 line-clamp-3 text-sm leading-relaxed text-muted-foreground">
                  {p.description || 'No project description added yet.'}
                </p>

                <div className="mt-auto flex items-center justify-between border-t border-border/60 pt-4">
                  <div className="flex items-center">
                    {visible.map((m, i) => {
                      const label = getMemberLabel(m);
                      return (
                        <div
                          key={`${label}-${i}`}
                          title={label}
                          style={{ marginLeft: i === 0 ? 0 : -8 }}
                          className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-card bg-muted font-mono text-[10px] font-medium text-foreground"
                        >
                          {initials(label)}
                        </div>
                      );
                    })}

                    {overflow > 0 && (
                      <div className="-ml-2 flex h-7 w-7 items-center justify-center rounded-full border-2 border-card bg-foreground font-mono text-[10px] font-medium text-background">
                        +{overflow}
                      </div>
                    )}
                  </div>

                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground transition-colors group-hover:text-foreground">
                    Open
                    <ArrowUpRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof FolderKanban;
  label: string;
  value: string | number;
}) {
  return (
    <div className="flex items-center gap-3.5 rounded-md border bg-background p-3.5">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border bg-muted/50 text-foreground">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
          {label}
        </p>
        <p className="mt-0.5 truncate text-lg font-semibold tracking-tight text-foreground">
          {value}
        </p>
      </div>
    </div>
  );
}
