import { Check, ChevronDown, Search } from 'lucide-react';
import { Checkbox as RadixCheckbox, Switch as RadixSwitch } from 'radix-ui';
import { useId, type ComponentProps, type ReactNode } from 'react';
import { cn } from './cn';

const CONTROL = 'w-full rounded-md border border-line-strong bg-surface text-sm text-ellipsis text-ink shadow-card placeholder:text-muted hover:border-faint focus-visible:outline-offset-0 disabled:bg-sunken disabled:text-muted aria-invalid:border-red';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(CONTROL, 'h-8 px-2.5', className)} {...props} />;
}

export function SearchInput({ className, ...props }: ComponentProps<'input'>) {
  return (
    <span className={cn('relative block', className)}>
      <Search size={14} aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted" />
      <input type="search" className={cn(CONTROL, 'h-8 pr-2.5 pl-8 [&::-webkit-search-cancel-button]:opacity-50')} {...props} />
    </span>
  );
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn(CONTROL, 'min-h-20 resize-y px-2.5 py-2 leading-relaxed', className)} {...props} />;
}

export function Select({ className, children, ...props }: ComponentProps<'select'>) {
  return (
    <span className={cn('relative inline-block', className)}>
      <select className={cn(CONTROL, 'h-8 appearance-none pr-8 pl-2.5')} {...props}>{children}</select>
      <ChevronDown size={14} aria-hidden className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted" />
    </span>
  );
}

/** Label, control, hint and error wired together for assistive technology. */
export function Field({ label, hint, error, required, children, className }: {
  label: ReactNode; hint?: ReactNode; error?: string | null; required?: boolean; className?: string;
  children: (props: { id: string; 'aria-describedby': string | undefined; 'aria-invalid': true | undefined }) => ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-ink-2">
        {label}
        {required ? <span className="ml-1 font-normal text-muted">(required)</span> : null}
      </label>
      {children({ id, 'aria-describedby': [hintId, errorId].filter(Boolean).join(' ') || undefined, 'aria-invalid': error ? true : undefined })}
      {hint ? <p id={hintId} className="mt-1 text-xs text-muted">{hint}</p> : null}
      {error ? <p id={errorId} role="alert" className="mt-1 text-xs font-medium text-red">{error}</p> : null}
    </div>
  );
}

export function Checkbox({ label, description, className, ...props }: ComponentProps<typeof RadixCheckbox.Root> & { label?: ReactNode; description?: ReactNode }) {
  const id = useId();
  const box = (
    <RadixCheckbox.Root
      id={id}
      className={cn('flex size-4 shrink-0 items-center justify-center rounded-xs border border-faint bg-surface transition-colors data-[state=checked]:border-teal data-[state=checked]:bg-teal data-[state=indeterminate]:border-teal data-[state=indeterminate]:bg-teal', !label && className)}
      {...props}
    >
      <RadixCheckbox.Indicator>
        {props.checked === 'indeterminate' ? <span className="block h-0.5 w-2 bg-white" /> : <Check size={12} strokeWidth={3} className="text-white" aria-hidden />}
      </RadixCheckbox.Indicator>
    </RadixCheckbox.Root>
  );
  if (!label) return box;
  return (
    <div className={cn('flex items-start gap-2', className)}>
      <span className="mt-0.5">{box}</span>
      <label htmlFor={id} className="text-sm text-ink">
        {label}
        {description ? <span className="block text-xs text-muted">{description}</span> : null}
      </label>
    </div>
  );
}

export function Switch({ label, description, className, ...props }: ComponentProps<typeof RadixSwitch.Root> & { label: ReactNode; description?: ReactNode }) {
  const id = useId();
  return (
    <div className={cn('flex items-start justify-between gap-4', className)}>
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
        {description ? <span className="mt-0.5 block text-xs font-normal text-muted">{description}</span> : null}
      </label>
      <RadixSwitch.Root id={id} className="relative mt-0.5 h-5 w-9 shrink-0 rounded-full border border-line-strong bg-sunken transition-colors data-[state=checked]:border-teal data-[state=checked]:bg-teal" {...props}>
        <RadixSwitch.Thumb className="block size-3.5 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-4.5" />
      </RadixSwitch.Root>
    </div>
  );
}

/** Mutually exclusive filter or view switch. */
export function Segmented<T extends string>({ value, onChange, options, label, size = 'md' }: {
  value: T; onChange: (value: T) => void; label: string; size?: 'sm' | 'md';
  options: Array<{ value: T; label: ReactNode; count?: number }>;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-md border border-line-strong bg-sunken p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-sm px-2.5 font-medium whitespace-nowrap text-muted transition-colors hover:text-ink',
            size === 'sm' ? 'h-6 text-xs' : 'h-6.5 text-sm',
            o.value === value && 'bg-surface text-ink shadow-card',
          )}
        >
          {o.label}
          {o.count !== undefined ? <span className="num text-2xs text-muted">{o.count}</span> : null}
        </button>
      ))}
    </div>
  );
}
