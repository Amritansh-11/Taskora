import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'sketch-pill inline-flex items-center px-2.5 py-0.5 text-xs font-semibold transition-colors',
  {
    variants: {
      variant: {
        default: 'bg-[#d0bfff] text-[#1e1e1e]',
        secondary: 'bg-[#ffec99] text-[#1e1e1e]',
        success: 'bg-[#b2f2bb] text-[#1e1e1e]',
        destructive: 'bg-[#ffc9c9] text-[#1e1e1e]',
        outline: 'bg-card text-foreground',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}
