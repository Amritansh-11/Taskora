'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Plus } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { apiRaw } from '@/lib/api';
import { CreateProjectDialog } from '@/components/create-project-dialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { Project } from '@/lib/types';
import { cn, initials } from '@/lib/utils';

type Tab = 'active' | 'archived';
type Member =
  | string
  | { user?: { name?: string; email?: string; _id?: string }; name?: string; email?: string; _id?: string };

const STICKY_COLORS = [
  'bg-[#ffec99]',
  'bg-[#b2f2bb]',
  'bg-[#a5d8ff]',
  'bg-[#ffc9c9]',
  'bg-[#d0bfff]',
];

function getMemberLabel(member: Member) {
  if (typeof member === 'string') return member;
  return member.user?.name ?? member.user?.email ?? member.name ?? member.email ?? 'U';
}

export default function DashboardPage() {
  const [items, setItems] = useState<Project[] | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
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
    <div className="space-y-8">
      {/* Header */}
      <section className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-4xl font-bold text-foreground sm:text-5xl">
            Your workspace board
          </h1>
          <p className="mt-1.5 text-sm font-medium text-muted-foreground">
            Pick up a sticky note to jump into tasks, teammates, and live updates.
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <span className="sketch-pill bg-card px-3 py-1 text-xs font-bold text-foreground">
              {items === null ? '—' : stats.projects} {tab} projects
            </span>
            <span className="sketch-pill bg-[#a5d8ff] px-3 py-1 text-xs font-bold text-[#1e1e1e]">
              {items === null ? '—' : stats.members} collaborators
            </span>
            <span className="sketch-pill bg-[#b2f2bb] px-3 py-1 text-xs font-bold text-[#1e1e1e]">
              Updated: {items === null ? '—' : stats.updated}
            </span>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Project status filter"
          className="sketch-pill inline-flex w-fit bg-card p-1 shadow-[2px_2px_0_var(--sketch-shadow)]"
        >
          {(['active', 'archived'] as Tab[]).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={cn(
                'rounded-full px-4 py-1.5 text-xs font-bold capitalize transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6965db]',
                tab === t
                  ? 'bg-[#6965db] text-white'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {t}
            </button>
          ))}
        </div>
      </section>

      {/* Grid */}
      {items === null ? (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="sketch-card h-48" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="sketch-dashed flex flex-col items-center bg-card/75 px-8 py-14 text-center">
          {/* Hand-drawn doodle empty state */}
          <svg
            width="92"
            height="76"
            viewBox="0 0 92 76"
            fill="none"
            className="mb-4 text-foreground"
            aria-hidden="true"
          >
            <rect
              x="14"
              y="12"
              width="58"
              height="52"
              rx="6"
              fill="#ffec99"
              stroke="currentColor"
              strokeWidth="2.2"
              transform="rotate(-3 14 12)"
            />
            <path
              d="M25 28H56M25 38H50M25 48H42"
              stroke="#1e1e1e"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path
              d="M65 44L78 24L83 28L70 48L63 50L65 44Z"
              fill="#a5d8ff"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>

          <h2 className="text-3xl font-bold text-foreground">
            {tab === 'active' ? 'Your board is blank!' : 'No archived notes yet'}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            {tab === 'active'
              ? 'Pin your first project sticky note to organize tasks, invite teammates, and track progress in real time.'
              : 'Archived projects will appear here whenever you clear them off your active board.'}
          </p>
          {tab === 'active' && (
            <CreateProjectDialog onCreated={() => setRefreshKey((k) => k + 1)}>
              <Button className="mt-6">
                <Plus className="h-4 w-4" />
                Create your first project
              </Button>
            </CreateProjectDialog>
          )}
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {items.map((p, index) => {
            const members = p.members as unknown as Member[];
            const visible = members.slice(0, 4);
            const overflow = members.length - 4;
            const stickyBg = STICKY_COLORS[index % STICKY_COLORS.length];
            const hoverTilt = index % 2 === 0 ? 'sticky-hover' : 'sticky-hover-alt';

            return (
              <Link
                key={p._id}
                href={`/projects/${p._id}`}
                className={cn(
                  'sketch-card group flex min-h-48 flex-col p-5 text-[#1e1e1e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6965db]',
                  stickyBg,
                  hoverTilt,
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-2xl font-bold leading-tight text-[#1e1e1e]">
                      {p.name}
                    </h2>
                    <p className="mt-0.5 text-xs font-semibold text-[#1e1e1e]/70">
                      Updated {formatDistanceToNow(new Date(p.updatedAt), { addSuffix: true })}
                    </p>
                  </div>

                  <span className="rounded-full border-[1.5px] border-[#1e1e1e] bg-white/80 px-2.5 py-0.5 text-[11px] font-bold capitalize text-[#1e1e1e]">
                    {p.status}
                  </span>
                </div>

                <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-[#1e1e1e]/85">
                  {p.description || 'No project description added yet.'}
                </p>

                <div className="mt-auto flex items-center justify-between pt-5">
                  <div className="flex items-center">
                    {visible.map((m, i) => {
                      const label = getMemberLabel(m);
                      return (
                        <div
                          key={`${label}-${i}`}
                          title={label}
                          style={{ marginLeft: i === 0 ? 0 : -8 }}
                          className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#1e1e1e] bg-white text-xs font-bold text-[#1e1e1e]"
                        >
                          {initials(label)}
                        </div>
                      );
                    })}

                    {overflow > 0 && (
                      <div className="-ml-2 flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#1e1e1e] bg-[#1e1e1e] text-xs font-bold text-white">
                        +{overflow}
                      </div>
                    )}
                  </div>

                  <span className="inline-flex items-center gap-1 rounded-full border-[1.5px] border-[#1e1e1e] bg-white/80 px-2.5 py-1 text-xs font-bold text-[#1e1e1e] transition-transform group-hover:translate-x-0.5">
                    Open
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {/* Floating Action Button */}
      {tab === 'active' && (
        <div className="fixed bottom-6 right-6 z-30">
          <CreateProjectDialog onCreated={() => setRefreshKey((k) => k + 1)}>
            <Button size="lg" className="gap-2 px-5 shadow-[3px_3px_0_var(--sketch-shadow)]">
              <Plus className="h-5 w-5" />
              New project
            </Button>
          </CreateProjectDialog>
        </div>
      )}
    </div>
  );
}
