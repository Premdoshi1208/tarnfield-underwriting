import { X } from 'lucide-react';
import { Dialog as RadixDialog, DropdownMenu, Popover as RadixPopover, Tooltip as RadixTooltip } from 'radix-ui';
import { useRef, useState, type ComponentProps, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { IconButton } from './button';
import { cn } from './cn';

// ---- Dialog -----------------------------------------------------------------

/** Gives the focus back to the control that opened a dialog. Radix does that only for a trigger of its own. */
export function useFocusReturn() {
  const opener = useRef<HTMLElement | null>(null);
  const isFree = () => document.activeElement === document.body;
  return {
    onOpenAutoFocus: () => { opener.current = document.activeElement as HTMLElement | null; },
    onCloseAutoFocus: (event: Event) => {
      event.preventDefault();
      // What the dialog led to may have taken the focus on purpose.
      if (isFree()) opener.current?.focus({ preventScroll: true });
      if (isFree()) focusHeading();
    },
  };
}

/** The control may be gone, for example after a decision. The heading says where the person is, and the next Tab goes on from there. */
function focusHeading(): void {
  const heading = document.querySelector<HTMLElement>('main h1');
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

export function Dialog({ open, onOpenChange, title, description, children, footer, size = 'md' }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: ReactNode; description?: ReactNode; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  const width = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' }[size];
  const focusReturn = useFocusReturn();
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-50 animate-fade-in bg-navy/45" />
        <RadixDialog.Content
          {...focusReturn}
          {...(description ? {} : { 'aria-describedby': undefined })}
          className={cn('fixed top-1/2 left-1/2 z-50 flex max-h-[min(860px,calc(100dvh-32px))] w-[calc(100vw-24px)] -translate-x-1/2 -translate-y-1/2 animate-fade-in flex-col rounded-lg border border-line bg-surface shadow-dialog focus:outline-none', width)}
        >
          <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-3.5">
            <div className="min-w-0">
              <RadixDialog.Title className="text-lg font-semibold text-ink">{title}</RadixDialog.Title>
              {description ? <RadixDialog.Description className="mt-0.5 text-sm text-muted">{description}</RadixDialog.Description> : null}
            </div>
            <RadixDialog.Close asChild><IconButton icon={X} label="Close" className="-mt-0.5 -mr-1.5" /></RadixDialog.Close>
          </header>
          <div className="scroll-slim min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer ? <footer className="flex flex-wrap items-center justify-end gap-2 rounded-b-lg border-t border-line bg-raised px-5 py-3">{footer}</footer> : null}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

// ---- Tooltip ----------------------------------------------------------------

export const TooltipProvider = RadixTooltip.Provider;

/** `tap` also opens it on touch, for a mark that does nothing else when it is pressed. */
export function Tooltip({ content, children, side = 'top', align = 'center', tap }: { content: ReactNode; children: ReactNode; side?: 'top' | 'bottom' | 'left' | 'right'; align?: 'start' | 'center' | 'end'; tap?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!content) return <>{children}</>;
  // Radix closes a tooltip on every press. Preventing the default keeps it from doing that.
  const pressed = { onPointerDown: (e: PointerEvent) => e.preventDefault(), onClick: (e: MouseEvent) => { e.preventDefault(); setOpen(true); } };
  return (
    <RadixTooltip.Root {...(tap ? { open, onOpenChange: setOpen } : {})}>
      <RadixTooltip.Trigger asChild {...(tap ? pressed : {})}>{children}</RadixTooltip.Trigger>
      <RadixTooltip.Portal>
        <RadixTooltip.Content side={side} align={align} sideOffset={6} collisionPadding={8} className="z-[60] max-w-72 animate-fade-in rounded-md bg-navy px-2.5 py-1.5 text-xs leading-snug text-white shadow-pop">
          {content}
          <RadixTooltip.Arrow className="fill-navy" />
        </RadixTooltip.Content>
      </RadixTooltip.Portal>
    </RadixTooltip.Root>
  );
}

// ---- Popover ----------------------------------------------------------------

export function Popover({ trigger, children, align = 'start', className, open, onOpenChange }: { trigger: ReactNode; children: ReactNode; align?: 'start' | 'center' | 'end'; className?: string; open?: boolean; onOpenChange?: (open: boolean) => void }) {
  return (
    <RadixPopover.Root {...(open === undefined ? {} : { open })} {...(onOpenChange ? { onOpenChange } : {})}>
      <RadixPopover.Trigger asChild>{trigger}</RadixPopover.Trigger>
      <RadixPopover.Portal>
        <RadixPopover.Content align={align} sideOffset={6} collisionPadding={12} className={cn('z-50 w-72 animate-rise rounded-lg border border-line bg-surface p-3 shadow-pop focus:outline-none', className)}>
          {children}
        </RadixPopover.Content>
      </RadixPopover.Portal>
    </RadixPopover.Root>
  );
}

// ---- Menu -------------------------------------------------------------------

export function Menu({ trigger, children, align = 'end', className }: { trigger: ReactNode; children: ReactNode; align?: 'start' | 'center' | 'end'; className?: string }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align={align} sideOffset={6} collisionPadding={8} className={cn('z-50 min-w-52 animate-rise rounded-lg border border-line bg-surface p-1 shadow-pop', className)}>
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function MenuItem({ className, ...props }: ComponentProps<typeof DropdownMenu.Item>) {
  return <DropdownMenu.Item className={cn('flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm text-ink outline-none data-[disabled]:cursor-not-allowed data-[disabled]:opacity-45 data-[highlighted]:bg-sunken', className)} {...props} />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <DropdownMenu.Label className="eyebrow px-2 pt-1.5 pb-1">{children}</DropdownMenu.Label>;
}

export function MenuSeparator() {
  return <DropdownMenu.Separator className="my-1 h-px bg-line" />;
}
