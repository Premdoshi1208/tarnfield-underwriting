import { AlertTriangle, CircleAlert, CircleCheck, Info, LoaderCircle, RotateCw, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from './button';
import { cn } from './cn';

export function Spinner({ size = 16, label }: { size?: number; label?: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-sm text-muted">
      <LoaderCircle size={size} className="animate-spin" aria-hidden />
      <span className={label ? '' : 'sr-only'}>{label ?? 'Loading'}</span>
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('animate-pulse rounded-md bg-sunken', className)} />;
}

export function EmptyState({ icon: Icon, title, children, action, className }: { icon?: LucideIcon; title: string; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center px-6 py-10 text-center', className)}>
      {Icon ? <Icon size={22} strokeWidth={1.6} className="mb-2.5 text-faint" aria-hidden /> : null}
      <p className="text-base font-medium text-ink">{title}</p>
      {children ? <div className="mt-1 max-w-md text-sm text-muted">{children}</div> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ title = 'This could not be loaded', message, onRetry, className }: { title?: string; message?: string; onRetry?: () => void; className?: string }) {
  return (
    <div role="alert" className={cn('flex flex-col items-center px-6 py-10 text-center', className)}>
      <CircleAlert size={22} strokeWidth={1.6} className="mb-2.5 text-red" aria-hidden />
      <p className="text-base font-medium text-ink">{title}</p>
      {message ? <p className="mt-1 max-w-md text-sm text-muted">{message}</p> : null}
      {onRetry ? <Button className="mt-4" icon={RotateCw} onClick={onRetry}>Try again</Button> : null}
    </div>
  );
}

const CALLOUT = {
  info: { icon: Info, box: 'border-blue-line bg-blue-tint', mark: 'text-blue' },
  success: { icon: CircleCheck, box: 'border-teal-line bg-teal-tint', mark: 'text-teal' },
  warning: { icon: AlertTriangle, box: 'border-amber-line bg-amber-tint', mark: 'text-amber' },
  danger: { icon: CircleAlert, box: 'border-red-line bg-red-tint', mark: 'text-red' },
} as const;

export function Callout({ tone = 'info', title, children, actions, className, role }: { tone?: keyof typeof CALLOUT; title?: ReactNode; children?: ReactNode; actions?: ReactNode; className?: string; role?: 'alert' | 'status' }) {
  const { icon: Icon, box, mark } = CALLOUT[tone];
  return (
    <div role={role} className={cn('flex gap-2.5 rounded-md border px-3 py-2.5 text-sm text-ink', box, className)}>
      <Icon size={16} strokeWidth={1.9} className={cn('mt-0.5 shrink-0', mark)} aria-hidden />
      <div className="min-w-0 flex-1">
        {title ? <p className="font-medium">{title}</p> : null}
        {children ? <div className={cn('text-ink-2', title ? 'mt-0.5' : null)}>{children}</div> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-1.5">{actions}</div> : null}
    </div>
  );
}

/** Horizontal proportion with a text equivalent. */
export function Meter({ value, max = 1, tone = 'teal', label, className }: { value: number; max?: number; tone?: 'teal' | 'amber' | 'red' | 'neutral'; label: string; className?: string }) {
  const pct = Math.max(0, Math.min(100, max === 0 ? 0 : (value / max) * 100));
  const track = { teal: 'bg-teal-tint', amber: 'bg-amber-tint', red: 'bg-red-tint', neutral: 'bg-slate-tint' }[tone];
  const fill = { teal: 'bg-chart-1', amber: 'bg-chart-2', red: 'bg-red', neutral: 'bg-faint' }[tone];
  return (
    <span role="meter" aria-label={label} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} className={cn('block h-1.5 overflow-hidden rounded-full', track, className)}>
      <span className={cn('block h-full rounded-full', fill)} style={{ width: `${pct}%` }} />
    </span>
  );
}
