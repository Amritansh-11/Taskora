'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import { LayoutDashboard, LogOut } from 'lucide-react';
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
import { cn, initials } from '@/lib/utils';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const hydrated = useAuth((s) => s.hydrated);
  const user = useAuth((s) => s.user);
  const clear = useAuth((s) => s.clear);

  useEffect(() => {
    if (hydrated && !user) router.replace('/login');
  }, [hydrated, user, router]);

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
      <div className="min-h-screen px-4 py-6">
        <div className="mx-auto mb-10 flex max-w-md justify-center">
          <Skeleton className="sketch-pill h-12 w-80" />
        </div>
        <div className="mx-auto max-w-6xl space-y-6">
          <Skeleton className="sketch-card h-28 w-full" />
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="sketch-card h-44" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!user) return null;

  const isDashboard = pathname === '/dashboard';

  return (
    <div className="flex min-h-screen flex-col">
      {/* Floating top-center island toolbar */}
      <div className="pointer-events-none sticky top-4 z-40 flex justify-center px-3">
        <header className="sketch-box pointer-events-auto flex flex-wrap items-center gap-2 bg-card px-3.5 py-2 sm:gap-3 sm:px-4">
          <BrandLogo href="/dashboard" size="sm" />

          <span
            aria-hidden="true"
            className="hidden h-5 w-[2px] bg-[var(--sketch-stroke)]/25 sm:inline-block"
          />

          <nav aria-label="Workspace navigation" className="flex items-center gap-1.5">
            <Link
              href="/dashboard"
              className={cn(
                'sketch-pill inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6965db]',
                isDashboard
                  ? 'bg-[#ffec99] text-[#1e1e1e]'
                  : 'bg-background text-foreground hover:bg-[#ffec99]/70 hover:text-[#1e1e1e]',
              )}
            >
              <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
              Projects
            </Link>
          </nav>

          <span
            aria-hidden="true"
            className="h-5 w-[2px] bg-[var(--sketch-stroke)]/25"
          />

          <div className="flex items-center gap-1.5">
            <ThemeToggle className="h-8 w-8" />
            <NotificationsBell />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  className="h-8 gap-2 bg-card pl-1 pr-2.5"
                  aria-label="User menu"
                >
                  <Avatar className="h-6 w-6 border border-[var(--sketch-stroke)]">
                    <AvatarFallback className="bg-[#d0bfff] text-[10px] font-bold text-[#1e1e1e]">
                      {initials(user.name)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="hidden max-w-[100px] truncate text-xs font-semibold sm:inline">
                    {user.name}
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem disabled className="opacity-100">
                  <div className="flex flex-col">
                    <span className="text-sm font-bold text-foreground">{user.name}</span>
                    <span className="text-xs text-muted-foreground">{user.email}</span>
                  </div>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/dashboard">All projects</Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={logout}
                  className="font-semibold text-[#c92a2a] focus:bg-[#ffc9c9] focus:text-[#1e1e1e] dark:text-[#ff8787]"
                >
                  <LogOut className="mr-2 h-4 w-4" />
                  Log out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
      </div>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-8 sm:px-6">
        {children}
      </main>
    </div>
  );
}
