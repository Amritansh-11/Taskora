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
      ? 'text-6xl sm:text-7xl'
      : size === 'lg'
        ? 'text-4xl'
        : size === 'sm'
          ? 'text-2xl'
          : 'text-3xl';

  const content = (
    <span className={cn('inline-flex items-baseline font-hand font-bold tracking-tight select-none', className)}>
      <span className={cn('leading-none text-foreground', textSize)}>
        Taskora<span className="text-muted-foreground">.</span>
      </span>
    </span>
  );

  if (!href) return content;

  return (
    <Link
      href={href}
      className="inline-flex items-center rounded-md px-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6965db]"
      aria-label="Taskora home"
    >
      {content}
    </Link>
  );
}
