import { Loader2 } from 'lucide-react';
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../cn';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
  fullWidth?: boolean;
}

const variants: Record<Variant, string> = {
  primary: 'bg-gold text-ink-950 hover:bg-gold-hover active:bg-gold-hover font-semibold',
  secondary: 'bg-ink-800 text-white border border-ink-700 hover:border-gold/60 hover:text-gold-soft',
  ghost: 'bg-transparent text-muted hover:text-white hover:bg-ink-800',
  danger: 'bg-transparent text-danger border border-danger/50 hover:bg-danger/10',
};
const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-xs gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
  lg: 'h-12 px-6 text-base gap-2',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    loading = false,
    icon,
    fullWidth,
    className,
    children,
    disabled,
    type,
    ...rest
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type ?? 'button'}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex select-none items-center justify-center rounded-xl transition-colors duration-200',
        'focus-visible:shadow-glow disabled:cursor-not-allowed disabled:opacity-50',
        variants[variant],
        sizes[size],
        fullWidth && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
});

export function buttonClasses(variant: Variant = 'primary', size: Size = 'md', fullWidth = false): string {
  return cn(
    'inline-flex select-none items-center justify-center rounded-xl transition-colors duration-200 focus-visible:shadow-glow',
    variants[variant],
    sizes[size],
    fullWidth && 'w-full',
  );
}
