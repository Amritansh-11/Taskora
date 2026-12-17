import Link from 'next/link';
import { BrandLogo } from '@/components/brand-logo';
import { ThemeToggle } from '@/components/theme-toggle';

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col">
      <header className="container flex max-w-5xl items-center justify-between pt-6">
        <BrandLogo href="/" size="md" />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link
            href="/"
            className="sketch-pill bg-card px-3 py-1.5 text-xs font-semibold text-foreground shadow-[2px_2px_0_var(--sketch-shadow)] transition-colors hover:bg-[#ffec99] hover:text-[#1e1e1e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6965db]"
          >
            Home
          </Link>
        </div>
      </header>

      <main className="container flex flex-1 flex-col items-center justify-center py-10">
        <div className="w-full max-w-md">{children}</div>
      </main>

      <footer className="py-5 text-center text-xs font-medium text-muted-foreground">
        Taskora. — Plan work, ship faster, see updates instantly.
      </footer>
    </div>
  );
}
