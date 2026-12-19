'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { useAuth } from '@/store/auth';
import { Button } from '@/components/ui/button';
import { BrandLogo } from '@/components/brand-logo';
import { ThemeToggle } from '@/components/theme-toggle';
import { LandingKanbanMockup } from '@/components/landing/kanban-mockup';

const CAPABILITIES = [
  {
    index: '01',
    title: 'Real-time board sync',
    description:
      'Socket-powered task creation, drag transitions, comments, and live edit presence across every open session.',
  },
  {
    index: '02',
    title: 'Structured access control',
    description:
      'Invite collaborators by email as Admins, Members, or Viewers, with project archiving and ownership transfer.',
  },
  {
    index: '03',
    title: 'Files, mentions & history',
    description:
      'Attach documents directly to tasks, @mention teammates in discussion threads, and audit project activity.',
  },
];

export default function HomePage() {
  const router = useRouter();
  const hydrated = useAuth((s) => s.hydrated);
  const user = useAuth((s) => s.user);

  useEffect(() => {
    if (hydrated && user) router.replace('/dashboard');
  }, [hydrated, user, router]);

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-background">
      {/* Faint architectural grid */}
      <div aria-hidden="true" className="bg-faint-grid-masked pointer-events-none fixed inset-0 -z-10" />

      {/* Minimal top header */}
      <header className="border-b bg-background">
        <div className="container flex h-14 max-w-6xl items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <BrandLogo href="/" size="sm" />
            <span className="hidden font-mono text-[10px] tracking-widest text-muted-foreground sm:inline">
              v2.0 — 2026
            </span>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Button variant="ghost" size="sm" asChild className="font-mono text-xs">
              <Link href="/login">Log in</Link>
            </Button>
            <Button size="sm" asChild className="font-mono text-xs">
              <Link href="/register">Create account</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="container max-w-6xl pb-16 pt-16 text-center sm:pb-20 sm:pt-24">
          <div className="mx-auto flex max-w-2xl flex-col items-center">
            <p
              className="animate-enter mb-5 font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground"
              style={{ animationDelay: '40ms' }}
            >
              Where teams stop losing track.
            </p>

            <h1
              className="animate-enter font-serif text-[64px] font-normal leading-none tracking-tight text-foreground sm:text-[80px]"
              style={{ animationDelay: '120ms' }}
            >
              Taskora<span className="text-muted-foreground/45">.</span>
            </h1>

            <p
              className="animate-enter mt-5 max-w-md font-mono text-[13px] font-light leading-relaxed text-muted-foreground"
              style={{ animationDelay: '200ms' }}
            >
              Plan work, ship faster, see updates instantly.
            </p>

            <div
              className="animate-enter mt-8 flex flex-wrap items-center justify-center gap-3"
              style={{ animationDelay: '280ms' }}
            >
              <Button
                asChild
                className="h-10 px-6 font-mono text-xs tracking-wide transition-transform active:scale-[0.98]"
              >
                <Link href="/login">
                  Log in
                  <ArrowRight className="ml-1.5 h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </Button>
              <Button
                variant="outline"
                asChild
                className="h-10 px-6 font-mono text-xs tracking-wide transition-transform active:scale-[0.98]"
              >
                <Link href="/register">Create account</Link>
              </Button>
            </div>
          </div>

          {/* CSS/SVG Kanban Preview */}
          <div className="animate-enter mt-14 sm:mt-16" style={{ animationDelay: '340ms' }}>
            <LandingKanbanMockup />
          </div>
        </section>

        {/* Capabilities strip */}
        <section className="border-t bg-card/50 py-14 sm:py-16">
          <div className="container max-w-6xl">
            <div className="grid gap-4 md:grid-cols-3">
              {CAPABILITIES.map((item) => (
                <div
                  key={item.index}
                  className="rounded-lg border bg-card p-5 transition-colors hover:border-foreground/30"
                >
                  <span className="font-mono text-[11px] tracking-widest text-muted-foreground">
                    {item.index}
                  </span>
                  <h2 className="mt-2 text-base font-medium tracking-tight text-foreground">
                    {item.title}
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t bg-background">
        <div className="container flex max-w-6xl flex-col items-center justify-between gap-3 py-6 sm:flex-row">
          <div className="flex items-center gap-3">
            <BrandLogo href="/" size="sm" />
            <span className="font-mono text-[11px] text-muted-foreground">
              real-time project workspace
            </span>
          </div>
          <div className="flex items-center gap-5 font-mono text-[11px] text-muted-foreground">
            <Link href="/login" className="transition-colors hover:text-foreground">
              Log in
            </Link>
            <Link href="/register" className="transition-colors hover:text-foreground">
              Register
            </Link>
            <span>© {new Date().getFullYear()} Taskora</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
