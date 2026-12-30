import { Tabs as RadixTabs } from 'radix-ui';
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { cn } from './cn';

export interface TabItem { value: string; label: ReactNode; count?: number; attention?: boolean }

/** For a row of tabs that can be wider than the window. The one that is open stays in view. */
export function useOpenTabInView(open: string): RefObject<HTMLDivElement | null> {
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = list.current;
    const tab = row?.querySelector<HTMLElement>('[aria-selected=true]');
    if (row && tab) row.scrollLeft = tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
  }, [open]);
  return list;
}

/** Underlined tabs. Panels are passed as children using TabPanel. */
export function Tabs({ label, value, onValueChange, items, children, className, listClassName }: { label: string; value: string; onValueChange: (value: string) => void; items: TabItem[]; children: ReactNode; className?: string; listClassName?: string }) {
  const list = useOpenTabInView(value);
  return (
    <RadixTabs.Root value={value} onValueChange={onValueChange} className={className}>
      <RadixTabs.List ref={list} aria-label={label} className={cn('scroll-slim relative flex shrink-0 gap-0.5 overflow-x-auto scroll-smooth border-b border-line px-3', listClassName)}>
        {items.map((t) => (
          <RadixTabs.Trigger
            key={t.value}
            value={t.value}
            className="relative inline-flex h-10 items-center gap-1.5 px-2.5 max-sm:px-2 text-sm font-medium whitespace-nowrap text-muted transition-colors outline-offset-[-2px] after:absolute after:inset-x-1.5 after:-bottom-px after:h-0.5 after:rounded-full after:bg-transparent hover:text-ink data-[state=active]:text-ink data-[state=active]:after:bg-teal"
          >
            {t.label}
            {t.count !== undefined && t.count > 0 ? (
              <span className={cn('num inline-flex h-4 min-w-4 items-center justify-center rounded-sm px-1 text-2xs font-semibold', t.attention ? 'bg-amber-tint text-amber' : 'bg-slate-tint text-ink-2')}>{t.count}</span>
            ) : null}
          </RadixTabs.Trigger>
        ))}
      </RadixTabs.List>
      {children}
    </RadixTabs.Root>
  );
}

export function TabPanel({ value, children, className }: { value: string; children: ReactNode; className?: string }) {
  return <RadixTabs.Content value={value} className={cn('focus-visible:outline-none', className)}>{children}</RadixTabs.Content>;
}
