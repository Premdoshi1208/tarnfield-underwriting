import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from './cn';

/** Horizontal scroll lives on the wrapper so wide tables never break the page. It is positioned, because hidden labels inside would otherwise widen the page. */
export function TableWrap({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('scroll-slim relative w-full overflow-x-auto', className)} {...props} />;
}

export function Table({ className, ...props }: ComponentProps<'table'>) {
  return <table className={cn('w-full border-collapse text-left text-sm', className)} {...props} />;
}

export type SortDirection = 'asc' | 'desc';

export function Th({ children, align, sort, onSort, className, ...props }: Omit<ComponentProps<'th'>, 'align'> & { align?: 'left' | 'right' | 'center'; sort?: SortDirection | null; onSort?: () => void }) {
  const Icon = sort === 'asc' ? ArrowUp : sort === 'desc' ? ArrowDown : ChevronsUpDown;
  return (
    <th
      scope="col"
      aria-sort={onSort ? (sort === 'asc' ? 'ascending' : sort === 'desc' ? 'descending' : 'none') : undefined}
      className={cn('h-8.5 border-b border-line bg-raised px-3 text-xs font-medium whitespace-nowrap text-muted', align === 'right' && 'text-right', align === 'center' && 'text-center', className)}
      {...props}
    >
      {onSort ? (
        <button type="button" onClick={onSort} className={cn('group inline-flex items-center gap-1 rounded-xs hover:text-ink', align === 'right' && 'flex-row-reverse', sort && 'text-ink')}>
          {children}
          <Icon size={12} aria-hidden className={cn(!sort && 'opacity-0 group-hover:opacity-60 group-focus-visible:opacity-60')} />
        </button>
      ) : children}
    </th>
  );
}

export function Td({ align, className, ...props }: Omit<ComponentProps<'td'>, 'align'> & { align?: 'left' | 'right' | 'center' }) {
  return <td className={cn('border-b border-line px-3 py-2 align-middle text-ink', align === 'right' && 'num text-right', align === 'center' && 'text-center', className)} {...props} />;
}

export function Tr({ interactive, selected, className, ...props }: ComponentProps<'tr'> & { interactive?: boolean; selected?: boolean }) {
  return <tr className={cn('last:[&>td]:border-b-0', interactive && 'cursor-pointer transition-colors hover:bg-raised', selected && 'bg-teal-tint/50 hover:bg-teal-tint/60', className)} {...props} />;
}

export function TableCaption({ children }: { children: ReactNode }) {
  return <caption className="sr-only">{children}</caption>;
}
