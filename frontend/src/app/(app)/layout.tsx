'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import { FolderKanban, LayoutDashboard, LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '@/store/auth';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api';
import { disconnectSocket } from '@/lib/socket';
import { NotificationsBell } from '@/components/notifications-bell';
import { BrandLogo } from '@/components/brand-logo';
import { ThemeToggle } from '@/components/theme-toggle';
import { CommandPalette } from '@/components/command-palette';
import { cn, initials } from '@/lib/utils';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const hydrated = useAuth((s) => s.hydrated);
  const user = useAuth((s) => s.user);
  const clear = useAuth((s) => s.clear);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (hydrated && !user) router.replace('/login');
  }, [hydrated, user, router]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const logout = async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch {}
    disconnectSocket();
    clear();
    router.replace('/login');
  };

  if (!hydrated) {
    return (
      <div className="flex min-h-screen bg-background">
        <aside className="hidden w-60 shrink-0 border-r bg-card p-5 lg:block">
          <Skeleton className="h-7 w-28" />
          <div className="mt-8 space-y-2">
            <Skeleton className="h-9 w-full rounded-md" />
            <Skeleton className="h-9 w-full rounded-md" />
          </div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-14 items-center justify-between border-b px-6">
            <Skeleton className="h-5 w-24" />
            <div className="flex items-center gap-3">
              <Skeleton className="h-8 w-8 rounded-md" />
              <Skeleton className="h-8 w-8 rounded-full" />
            </div>
          </header>
          <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-8 sm:px-6">
            <Skeleton className="h-36 w-full rounded-lg" />
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-44 rounded-lg" />
              ))}
            </div>
          </main>
        </div>
      </div>
    );
  }

  if (!user) return null;

  const isDashboard = pathname === '/dashboard';
  const isProject = pathname.startsWith('/projects/');

  const sidebarNav = (
    <div className="flex h-full flex-col bg-card">
      <div className="flex h-14 items-center justify-between border-b px-5">
        <BrandLogo href="/dashboard" size="sm" />
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
          aria-label="Close navigation menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav aria-label="Workspace navigation" className="flex-1 space-y-1 px-3 py-5">
        <p className="px-3 pb-2 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
          Workspace
        </p>

        <Link
          href="/dashboard"
          className={cn(
            'relative flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            isDashboard
              ? 'bg-muted font-medium text-foreground'
              : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              'absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-full bg-foreground transition-opacity duration-150',
              isDashboard ? 'opacity-100' : 'opacity-0',
            )}
          />
          <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Dashboard</span>
        </Link>

        {isProject && (
          <div className="relative flex items-center gap-2.5 rounded-md bg-muted px-3 py-2 text-sm font-medium text-foreground">
            <span
              aria-hidden="true"
              className="absolute bottom-1.5 left-0 top-1.5 w-0.5 rounded-full bg-foreground"
            />
            <FolderKanban className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Project board</span>
          </div>
        )}
      </nav>

      <div className="space-y-3 border-t p-4">
        <div className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 font-mono text-[11px] text-muted-foreground">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400" />
          <span>Live sync ready</span>
        </div>

        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex min-w-0 items-center gap-2.5">
            <Avatar className="h-8 w-8 border">
              <AvatarFallback className="bg-muted font-mono text-[11px] font-medium text-foreground">
                {initials(user.name)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-foreground">{user.name}</p>
              <p className="truncate font-mono text-[10px] text-muted-foreground">{user.email}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={logout}
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Log out"
            title="Log out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-background">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 border-r bg-card lg:block">
        {sidebarNav}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-64 border-r bg-card shadow-lg">
            {sidebarNav}
          </aside>
        </div>
      )}

      {/* Main workspace column */}
      <div className="relative flex min-w-0 flex-1 flex-col">
        <div aria-hidden="true" className="bg-faint-grid pointer-events-none fixed inset-0 -z-10 opacity-60" />

        <header className="sticky top-0 z-40 border-b bg-background">
          <div className="flex h-14 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded-md border bg-card p-1.5 text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
                aria-label="Open navigation menu"
              >
                <Menu className="h-4 w-4" />
              </button>

              <div className="lg:hidden">
                <BrandLogo href="/dashboard" size="sm" />
              </div>

              <span className="hidden font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground lg:inline">
                {isProject ? 'Workspace / Project' : 'Workspace / Dashboard'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <ThemeToggle />
              <NotificationsBell />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    className="h-8 gap-2 rounded-md border border-transparent px-1.5 hover:border-border hover:bg-muted"
                    aria-label="User menu"
                  >
                    <Avatar className="h-7 w-7 border">
                      <AvatarFallback className="bg-muted font-mono text-[10px] font-medium text-foreground">
                        {initials(user.name)}
                      </AvatarFallback>
                    </Avatar>
                    <span className="hidden max-w-[120px] truncate text-xs font-medium text-foreground sm:inline">
                      {user.name}
                    </span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem disabled className="opacity-100">
                    <div className="flex flex-col">
                      <span className="text-sm font-medium text-foreground">{user.name}</span>
                      <span className="font-mono text-[11px] text-muted-foreground">{user.email}</span>
                    </div>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href="/dashboard">Dashboard</Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={logout} className="text-destructive focus:text-destructive">
                    <LogOut className="mr-2 h-4 w-4" />
                    Log out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          {children}
        </main>
      </div>
      <CommandPalette />
    </div>
  );
}
