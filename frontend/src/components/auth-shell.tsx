import Link from 'next/link';
import { BrandLogo } from '@/components/brand-logo';
import { ThemeToggle } from '@/components/theme-toggle';

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-background">
      <div aria-hidden="true" className="bg-faint-grid-masked pointer-events-none fixed inset-0 -z-10" />

      <header className="container flex h-14 max-w-5xl items-center justify-between">
        <BrandLogo href="/" size="sm" />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link
            href="/"
            className="rounded-md px-2.5 py-1.5 font-mono text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            Back
          </Link>
        </div>
      </header>

      <main className="container flex flex-1 flex-col items-center justify-center py-10">
        <div className="w-full max-w-md animate-enter">{children}</div>
      </main>

      <footer className="py-5 text-center font-mono text-[11px] text-muted-foreground">
        Taskora — Plan work, ship faster, see updates instantly.
      </footer>
    </div>
  );
}
