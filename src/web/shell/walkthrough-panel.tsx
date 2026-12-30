/** The guided walkthrough on screen. It must never cover what a step asks people to press. */
import { ArrowRight, Check, ChevronRight, ListChecks, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate, type Location } from 'react-router';
import type { WalkthroughStep } from '../../shared/api';
import { personById, ROLE_LABEL } from '../../shared/people';
import { useActAs } from '../lib/queries';
import { useSession } from '../lib/session';
import { Button, IconButton } from '../ui/button';
import { cn } from '../ui/cn';
import { useWalkthrough } from './walkthrough';

/** Wide windows have room for a card above the page. Smaller ones give it a row of its own below the page. */
export function WalkthroughPanel({ wide, side }: { wide: boolean; side: 'left' | 'right' }) {
  const { persona } = useSession();
  const { view, begin } = useWalkthrough();
  const navigate = useNavigate();
  const actAs = useActAs();
  const panel = useRef<HTMLElement>(null);

  // What was pressed is gone after each change, so the keyboard continues where the person looks next.
  const shown = useRef(view);
  useEffect(() => {
    if (shown.current === view) return;
    shown.current = view;
    const next = view === 'list' ? panel.current?.querySelector<HTMLElement>('[aria-current=step], ol button') : document.getElementById('main');
    next?.focus({ preventScroll: true });
  }, [view]);

  if (view === 'closed') return null;
  const go = async (step: WalkthroughStep) => {
    begin(step);
    if (step.personaId && step.personaId !== persona.id) await actAs.mutateAsync(step.personaId).catch(() => undefined);
    void navigate(step.href);
  };
  return (
    <aside
      ref={panel}
      aria-label="Guided walkthrough"
      className={cn(
        'z-40 shrink-0 border-line-strong bg-surface print:hidden',
        wide ? 'absolute animate-rise rounded-lg border shadow-pop' : 'border-t',
        // The document pane ends with the quote of the selected evidence, which stays readable below the card.
        wide && (side === 'left' ? 'bottom-14 left-4' : 'right-4 bottom-4'),
      )}
    >
      {view === 'list' ? <AllSteps onOpen={go} className={!wide ? 'max-h-[56dvh]' : cn('w-84', side === 'left' ? 'max-h-[calc(100dvh-280px)]' : 'max-h-[calc(100dvh-88px)]')} />
        : wide ? <StepCard onOpen={go} /> : <StepBar onOpen={go} />}
    </aside>
  );
}

type OpenStep = (step: WalkthroughStep) => Promise<void>;

function AllSteps({ onOpen, className }: { onOpen: OpenStep; className: string }) {
  const { persona } = useSession();
  const { submissionId, steps, current, done, total, close } = useWalkthrough();
  return (
    <div className={cn('flex flex-col', className)}>
      <header className="flex items-start justify-between gap-3 border-b border-line px-4 pt-3 pb-2.5">
        <div>
          <h2 className="text-base font-semibold">From gap to decision</h2>
          <p className="text-xs text-muted">About two minutes with {submissionId}. {done} of {total} done.</p>
        </div>
        <IconButton icon={X} label="Close walkthrough" size="sm" onClick={close} className="-mr-1.5" />
      </header>
      <ol className="scroll-slim min-h-0 flex-1 overflow-y-auto p-1.5">
        {steps.map((step, i) => {
          const isCurrent = step === current;
          const other = otherPerson(step, persona.id);
          return (
            <li key={step.id}>
              <button type="button" onClick={() => void onOpen(step)} aria-current={isCurrent ? 'step' : undefined} className={cn('group flex w-full items-start gap-2.5 rounded-md px-2.5 py-1.5 text-left transition-colors hover:bg-raised', isCurrent && 'bg-teal-tint/60 hover:bg-teal-tint')}>
                <StepMark number={i + 1} done={step.done} current={isCurrent} />
                <span className="min-w-0 flex-1">
                  <span className={cn('block text-sm', step.done ? 'text-muted' : 'text-ink', isCurrent && 'font-medium')}>{step.title}</span>
                  {isCurrent ? <span className="mt-0.5 block text-xs text-ink-2">{step.detail}{other ? ` Opens as ${other.name}, ${ROLE_LABEL[other.role]}.` : ''}</span> : null}
                </span>
                <ChevronRight size={14} aria-hidden className={cn('mt-0.5 shrink-0 text-faint opacity-0 transition-opacity group-hover:opacity-100', isCurrent && 'text-teal opacity-100')} />
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

const ALL_DONE = { title: 'All steps are done', detail: 'The decision and its record are in the audit trail. Reset the demo to start again.' };

function StepCard({ onOpen }: { onOpen: OpenStep }) {
  const { persona } = useSession();
  const { steps, current, open, close } = useWalkthrough();
  const isHere = useIsHere(current);
  const { title, detail } = current ?? ALL_DONE;
  const other = current ? otherPerson(current, persona.id) : null;
  return (
    <div className="flex w-80 items-start gap-2.5 py-3 pr-2.5 pl-3.5">
      <StepMark number={current ? steps.indexOf(current) + 1 : null} done={!current} current />
      <div className="min-w-0 flex-1">
        <div aria-live="polite">
          <h2 className="text-sm font-semibold">{title}</h2>
          <p className="mt-0.5 text-xs text-ink-2">{detail}</p>
        </div>
        <div className="mt-2 flex items-center gap-1.5">
          {current && !isHere ? <Button size="sm" iconRight={ArrowRight} onClick={() => void onOpen(current)}>{other ? `Continue as ${other.name}` : 'Open this step'}</Button> : null}
          <Button size="sm" variant="ghost" onClick={open} className={cn(isHere && '-ml-2.5')}>All steps</Button>
        </div>
      </div>
      <IconButton icon={X} label="Close walkthrough" size="sm" onClick={close} className="-mt-1" />
    </div>
  );
}

function StepBar({ onOpen }: { onOpen: OpenStep }) {
  const { steps, current, open, close } = useWalkthrough();
  const isHere = useIsHere(current);
  const { title, detail } = current ?? ALL_DONE;
  return (
    <div className="flex items-center gap-2.5 py-1.5 pr-2 pl-3 sm:pr-4 sm:pl-5">
      <StepMark number={current ? steps.indexOf(current) + 1 : null} done={!current} current />
      <div aria-live="polite" className="min-w-0 flex-1">
        <h2 className="text-sm leading-tight font-medium">{title}</h2>
        <p className="truncate text-xs text-muted max-sm:hidden">{detail}</p>
      </div>
      <div className="flex shrink-0 items-center">
        {current && !isHere ? <Button size="sm" onClick={() => void onOpen(current)} className="mr-1">Open</Button> : null}
        <IconButton icon={ListChecks} label="All steps" onClick={open} />
        <IconButton icon={X} label="Close walkthrough" onClick={close} />
      </div>
    </div>
  );
}

function StepMark({ number, done, current }: { number: number | null; done: boolean; current: boolean }) {
  return (
    <span className={cn('num mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold', done ? 'border-teal bg-teal text-white' : current ? 'border-teal text-teal' : 'border-line-strong text-muted')}>
      {done ? <Check size={11} strokeWidth={3} aria-label="Done" /> : number}
    </span>
  );
}

/** The person a step belongs to, when somebody else is acting now. */
const otherPerson = (step: WalkthroughStep, personaId: string) => (step.personaId !== personaId ? personById(step.personaId) : null);

/** True when the current step is about what is already on screen. */
function useIsHere(step: WalkthroughStep | null): boolean {
  const { persona } = useSession();
  const location = useLocation();
  return step !== null && samePlace(location, new URL(step.href, window.location.origin)) && otherPerson(step, persona.id) === null;
}

const samePlace = (a: Location | URL, b: URL) => a.pathname === b.pathname && tabOf(a) === tabOf(b);
const tabOf = ({ search }: { search: string }) => new URLSearchParams(search).get('tab');
