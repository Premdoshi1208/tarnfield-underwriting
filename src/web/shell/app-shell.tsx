import { Dialog } from 'radix-ui';
import { lazy, Suspense, useRef, useState } from 'react';
import { Outlet, useLocation, useMatch } from 'react-router';
import { toast } from 'sonner';
import { UNREACHABLE } from '../lib/api';
import { useMediaQuery, useStoredState } from '../lib/hooks';
import { cn } from '../ui/cn';
import { useFocusReturn } from '../ui/overlay';
import { ConnectionStrip } from './connection-strip';
import { ErrorBoundary } from './error-boundary';
import { IntakeContext } from './intake-context';
import { useScrollMemory } from './scroll';
import { Sidebar } from './sidebar';
import { Toasts } from './toasts';
import { Topbar } from './topbar';
import { useWalkthrough } from './walkthrough';
import { WalkthroughPanel } from './walkthrough-panel';

const loadIntake = () => import('../pages/intake/intake-dialog').then((m) => ({ default: m.IntakeDialog }));
const IntakeDialog = lazy(loadIntake);

export function AppShell() {
  const { pathname } = useLocation();
  const inSubmission = useMatch('/submissions/:id') !== null;
  const wide = useMediaQuery('(min-width: 1024px)');
  const veryWide = useMediaQuery('(min-width: 1560px)');
  const walkthrough = useWalkthrough();
  const [preference, setPreference] = useStoredState<'auto' | 'open' | 'closed'>('sidebar', 'auto');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [intakeOpen, setIntakeOpen] = useState(false);
  const main = useRef<HTMLElement>(null);
  useScrollMemory(main);
  const focusReturn = useFocusReturn();
  // The evidence workspace needs the width, so the sidebar steps back there unless the person says otherwise.
  const collapsed = preference === 'closed' || (preference === 'auto' && inSubmission && !veryWide);
  // Loaded before it opens, so that a missing connection is a message and not a broken page.
  const openIntake = () => void loadIntake().then(() => setIntakeOpen(true), () => toast.error(UNREACHABLE));

  // Room below the content, so that everything can be scrolled out from under the walkthrough. The submission page scrolls inside its panes.
  const room = wide && !inSubmission ? { closed: null, step: 'pb-36', list: 'pb-[560px]' }[walkthrough.view] : null;
  // Messages appear at the bottom left, where the walkthrough can be as well.
  const lift = walkthrough.view === 'closed' ? 0 : !wide ? 48 : inSubmission ? 184 : 0;

  return (
    <IntakeContext.Provider value={openIntake}>
      <a href="#main" className="skip-link">Skip to content</a>
      <div className="flex h-dvh overflow-hidden">
        <aside className="hidden shrink-0 lg:block print:hidden"><Sidebar collapsed={collapsed} onToggle={() => setPreference(collapsed ? 'open' : 'closed')} /></aside>

        <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-50 animate-fade-in bg-navy/50 lg:hidden" />
            <Dialog.Content {...focusReturn} aria-describedby={undefined} className="fixed inset-y-0 left-0 z-50 focus:outline-none lg:hidden">
              <Dialog.Title className="sr-only">Navigation</Dialog.Title>
              <Sidebar collapsed={false} onNavigate={() => setMobileOpen(false)} />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>

        <div className="relative flex min-w-0 flex-1 flex-col">
          <Topbar onMenu={() => setMobileOpen(true)} onNewSubmission={openIntake} />
          <ConnectionStrip />
          <main ref={main} id="main" tabIndex={-1} className={cn('scroll-slim relative min-h-0 flex-1 overflow-y-auto focus:outline-none', room)}>
            <ErrorBoundary key={pathname}>
              <Outlet />
            </ErrorBoundary>
          </main>
          <WalkthroughPanel wide={wide} side={inSubmission ? 'left' : 'right'} />
        </div>
      </div>
      <Toasts lift={lift} />
      {intakeOpen ? <Suspense fallback={null}><IntakeDialog open={intakeOpen} onOpenChange={setIntakeOpen} /></Suspense> : null}
    </IntakeContext.Provider>
  );
}
