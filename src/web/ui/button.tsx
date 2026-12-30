import { LoaderCircle, type LucideIcon } from 'lucide-react';
import { Slot } from 'radix-ui';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from './cn';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'quiet';
type Size = 'sm' | 'md' | 'lg';

const VARIANT: Record<Variant, string> = {
  primary: 'bg-teal text-white border-teal hover:bg-teal-hover hover:border-teal-hover shadow-card',
  secondary: 'bg-surface text-ink border-line-strong hover:bg-raised hover:border-faint shadow-card',
  ghost: 'bg-transparent text-ink-2 border-transparent hover:bg-sunken hover:text-ink',
  danger: 'bg-red text-white border-red hover:brightness-95 shadow-card',
  quiet: 'bg-transparent text-teal border-transparent hover:bg-teal-tint',
};

const SIZE: Record<Size, string> = {
  sm: 'h-7 px-2.5 text-xs gap-1.5',
  md: 'h-8 px-3 text-sm gap-1.5',
  lg: 'h-9.5 px-4 text-base gap-2',
};

export interface ButtonProps extends Omit<ComponentProps<'button'>, 'ref'> {
  variant?: Variant;
  size?: Size;
  icon?: LucideIcon;
  iconRight?: LucideIcon;
  loading?: boolean;
  /** Render as the child element, for links that look like buttons. */
  asChild?: boolean;
  children?: ReactNode;
}

export function Button({ variant = 'secondary', size = 'md', icon: Icon, iconRight: IconRight, loading, asChild, className, children, disabled, type, ...props }: ButtonProps) {
  const classes = cn(
    'inline-flex shrink-0 items-center justify-center rounded-md border font-medium whitespace-nowrap transition-colors duration-100 select-none',
    'disabled:opacity-50 disabled:shadow-none aria-disabled:opacity-50',
    VARIANT[variant],
    SIZE[size],
    className,
  );
  if (asChild) return <Slot.Root className={classes}>{children}</Slot.Root>;
  const iconSize = size === 'sm' ? 13 : 15;
  return (
    <button type={type ?? 'button'} className={classes} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
      {loading ? <LoaderCircle size={iconSize} className="animate-spin" aria-hidden /> : Icon ? <Icon size={iconSize} strokeWidth={1.9} aria-hidden /> : null}
      {children}
      {IconRight ? <IconRight size={iconSize} strokeWidth={1.9} aria-hidden /> : null}
    </button>
  );
}

/** Icon-only button. The label is required because it is the accessible name. */
export function IconButton({ icon: Icon, label, size = 'md', className, ...props }: Omit<ComponentProps<'button'>, 'ref' | 'children'> & { icon: LucideIcon; label: string; size?: 'sm' | 'md' }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-md text-muted transition-colors duration-100 hover:bg-sunken hover:text-ink disabled:opacity-40 disabled:hover:bg-transparent',
        size === 'sm' ? 'size-6.5' : 'size-8',
        className,
      )}
      {...props}
    >
      <Icon size={size === 'sm' ? 14 : 16} strokeWidth={1.8} aria-hidden />
    </button>
  );
}
