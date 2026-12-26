'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Calendar, CheckSquare, FolderKanban, LayoutDashboard, Loader2, PenTool } from 'lucide-react';
import { api } from '@/lib/api';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command';

interface SearchResponse {
  projects: { _id: string; name: string; status: string }[];
  tasks: {
    _id: string;
    title: string;
    status: string;
    priority: string;
    projectId: string;
    projectName: string;
  }[];
}

export function CommandPalette() {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchResponse>({ projects: [], tasks: [] });

  const currentProjectId = pathname.match(/^\/projects\/([^/]+)/)?.[1] ?? null;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!open) return;

    let alive = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api<SearchResponse>(`/api/search?q=${encodeURIComponent(query.trim())}`);
        if (alive) setResults(res);
      } catch {
        if (alive) setResults({ projects: [], tasks: [] });
      } finally {
        if (alive) setLoading(false);
      }
    }, 200);

    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [open, query]);

  const navActions = useMemo(() => {
    const items: { id: string; label: string; href: string; icon: typeof LayoutDashboard }[] = [
      { id: 'dashboard', label: 'Go to Dashboard', href: '/dashboard', icon: LayoutDashboard },
    ];
    if (currentProjectId) {
      items.push(
        {
          id: 'whiteboard',
          label: 'Open Project Whiteboard',
          href: `/projects/${currentProjectId}/whiteboard`,
          icon: PenTool,
        },
        {
          id: 'calendar',
          label: 'Open Project Calendar',
          href: `/projects/${currentProjectId}?tab=calendar`,
          icon: Calendar,
        },
      );
    }
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => item.label.toLowerCase().includes(q));
  }, [currentProjectId, query]);

  const navigate = (href: string) => {
    setOpen(false);
    setQuery('');
    router.push(href);
  };

  return (
    <CommandDialog open={open} onOpenChange={setOpen} shouldFilter={false}>
      <CommandInput
        value={query}
        onValueChange={setQuery}
        placeholder="Search projects, tasks, or jump to a view…"
      />
      <CommandList>
        {loading && (
          <div className="flex items-center gap-2 px-3 py-2 font-mono text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            <span>Searching…</span>
          </div>
        )}

        {!loading &&
          navActions.length === 0 &&
          results.projects.length === 0 &&
          results.tasks.length === 0 && <CommandEmpty>No matching results.</CommandEmpty>}

        {navActions.length > 0 && (
          <CommandGroup heading="Quick navigation">
            {navActions.map((item) => {
              const Icon = item.icon;
              return (
                <CommandItem key={item.id} value={item.id} onSelect={() => navigate(item.href)}>
                  <span className="flex items-center gap-2">
                    <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    <span>{item.label}</span>
                  </span>
                </CommandItem>
              );
            })}
          </CommandGroup>
        )}

        {results.projects.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Projects">
              {results.projects.map((project) => (
                <CommandItem
                  key={project._id}
                  value={`project-${project._id}`}
                  onSelect={() => navigate(`/projects/${project._id}`)}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <FolderKanban className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="truncate">{project.name}</span>
                  </span>
                  <span className="rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase text-muted-foreground">
                    {project.status}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {results.tasks.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Tasks">
              {results.tasks.map((task) => (
                <CommandItem
                  key={task._id}
                  value={`task-${task._id}`}
                  onSelect={() => navigate(`/projects/${task.projectId}?task=${task._id}`)}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <CheckSquare className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="truncate">{task.title}</span>
                  </span>
                  <span className="shrink-0 truncate font-mono text-[10px] text-muted-foreground">
                    {task.projectName}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}
      </CommandList>
    </CommandDialog>
  );
}
