import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'sketch-btn inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6965db] disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'bg-[#6965db] text-white hover:bg-[#5b57cc]',
        destructive: 'bg-[#ffc9c9] text-[#1e1e1e] hover:bg-[#ffb6b6]',
        outline: 'bg-card text-foreground hover:bg-[#ffec99] hover:text-[#1e1e1e]',
        secondary: 'bg-[#ffec99] text-[#1e1e1e] hover:bg-[#ffe478]',
        ghost:
          'border-transparent shadow-none hover:border-[var(--sketch-stroke)] hover:bg-muted/80 hover:shadow-[2px_2px_0_var(--sketch-shadow)] active:translate-x-0 active:translate-y-0',
        link: 'border-0 shadow-none text-[#6965db] underline-offset-4 hover:underline active:translate-x-0 active:translate-y-0',
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-9 px-3 text-xs',
        lg: 'h-11 px-6 text-base',
        icon: 'h-9 w-9 p-0',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  },
);
Button.displayName = 'Button';

export { Button, buttonVariants };
