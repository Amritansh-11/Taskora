'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/store/auth';
import { BrandLogo } from '@/components/brand-logo';
import { LandingKanbanMockup } from '@/components/landing/kanban-mockup';
import { TaskoraCrowdHero } from '@/components/landing/taskora-crowd-hero';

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
      {/* Animated Crowd Hero */}
      <TaskoraCrowdHero />

      <main className="flex-1">
        {/* CSS/SVG Kanban Preview */}
        <section className="container max-w-6xl pb-16 pt-12 text-center sm:pb-20 sm:pt-16">
          <LandingKanbanMockup />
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
