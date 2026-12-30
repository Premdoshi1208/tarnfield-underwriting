import { Tooltip as RadixTooltip } from 'radix-ui';
import { useState, type ReactNode } from 'react';
import { cn } from './cn';

/** A word that explains itself on hover, on focus and on tap. The plain tooltip stays closed on a touch screen. */
export function Explained({ note, children, className }: { note: ReactNode; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <RadixTooltip.Root open={open} onOpenChange={setOpen}>
      <RadixTooltip.Trigger
        type="button"
        // Radix closes a tooltip on click. A tap is a click, so here a click opens it.
        onClick={(event) => { event.preventDefault(); setOpen(true); }}
        className={cn('rounded-xs underline decoration-dotted underline-offset-3', className)}
      >
        {children}
      </RadixTooltip.Trigger>
      <RadixTooltip.Portal>
        <RadixTooltip.Content side="bottom" sideOffset={6} collisionPadding={8} className="z-[60] max-w-72 animate-fade-in rounded-md bg-navy px-2.5 py-1.5 text-xs leading-snug text-white shadow-pop">
          {note}
          <RadixTooltip.Arrow className="fill-navy" />
        </RadixTooltip.Content>
      </RadixTooltip.Portal>
    </RadixTooltip.Root>
  );
}
