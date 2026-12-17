'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/store/auth';
import { Button } from '@/components/ui/button';
import { BrandLogo } from '@/components/brand-logo';
import { ThemeToggle } from '@/components/theme-toggle';
import { LandingKanbanMockup } from '@/components/landing/kanban-mockup';

export default function HomePage() {
  const router = useRouter();
  const hydrated = useAuth((s) => s.hydrated);
  const user = useAuth((s) => s.user);

  useEffect(() => {
    if (hydrated && user) router.replace('/dashboard');
  }, [hydrated, user, router]);

  return (
    <div className="relative flex min-h-screen flex-col">
      {/* Minimal floating top-right utility */}
      <header className="container flex max-w-6xl items-center justify-between pt-6">
        <div className="sketch-pill inline-flex items-center gap-2 bg-card px-3.5 py-1.5 text-xs font-semibold text-foreground shadow-[2px_2px_0_var(--sketch-shadow)]">
          <span className="h-2 w-2 rounded-full bg-[#6965db]" />
          Whiteboard Kanban
        </div>
        <ThemeToggle />
      </header>

      <main className="container flex max-w-6xl flex-1 flex-col items-center justify-center py-12 text-center sm:py-16">
        {/* Centered hand-drawn wordmark + underline squiggle */}
        <div className="flex flex-col items-center">
          <h1 className="sr-only">Taskora.</h1>
          <BrandLogo href="/" size="xl" />

          <svg
            width="180"
            height="14"
            viewBox="0 0 180 14"
            fill="none"
            className="mt-1 text-[#6965db]"
            aria-hidden="true"
          >
            <path
              d="M4 9C44 3 122 12 176 5"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </svg>

          <p className="mt-5 max-w-lg text-base font-medium text-muted-foreground sm:text-lg">
            Plan work, ship faster, see updates instantly.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <Button size="lg" asChild>
              <Link href="/login">Log in</Link>
            </Button>
            <Button size="lg" variant="secondary" asChild>
              <Link href="/register">Create account</Link>
            </Button>
          </div>
        </div>

        {/* Doodle Kanban board illustration */}
        <div className="mt-12 w-full sm:mt-16">
          <LandingKanbanMockup />
        </div>
      </main>

      <footer className="py-6 text-center text-xs font-medium text-muted-foreground">
        Taskora. — Plan work, ship faster, see updates instantly.
      </footer>
    </div>
  );
}
