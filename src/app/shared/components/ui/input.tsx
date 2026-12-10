import * as React from 'react';
import { Input as InputPrimitive } from '@base-ui/react/input';
import { cn } from '@/app/shared/lib/utils';

export interface InputProps extends Omit<React.ComponentProps<'input'>, 'size'> {
  size?: 'sm' | 'default' | 'lg';
}

function Input({ className, type, size = 'default', ...props }: InputProps) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      data-size={size}
      className={cn(
        'w-full min-w-0 rounded-md border border-border bg-card px-2.5 text-xs text-foreground transition-colors outline-none placeholder:text-muted-foreground/70 hover:border-input focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20',
        size === 'sm' && 'h-[26px] px-2 text-[11px]',
        size === 'default' && 'h-[30px]',
        size === 'lg' && 'h-9 px-3 text-xs',
        className,
      )}
      {...props}
    />
  );
}

export { Input };
