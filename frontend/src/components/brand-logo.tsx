import Link from 'next/link';
import { cn } from '@/lib/utils';

interface BrandLogoProps {
  href?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

export function BrandLogo({
  href = '/',
  size = 'md',
  className,
}: BrandLogoProps) {
  const textSize =
    size === 'xl'
      ? 'text-[56px] sm:text-[72px]'
      : size === 'lg'
        ? 'text-4xl'
        : size === 'sm'
          ? 'text-xl'
          : 'text-2xl';

  const content = (
    <span
      className={cn(
        'inline-flex items-baseline font-serif font-normal leading-none tracking-tight select-none text-foreground',
        textSize,
        className,
      )}
    >
      Taskora
      <span className="text-muted-foreground/45">.</span>
    </span>
  );

  if (!href) return content;

  return (
    <Link
      href={href}
      className="inline-flex items-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      aria-label="Taskora home"
    >
      {content}
    </Link>
  );
}
