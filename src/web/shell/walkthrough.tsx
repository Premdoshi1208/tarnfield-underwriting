import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useMatch } from 'react-router';
import type { WalkthroughStep } from '../../shared/api';
import { api } from '../lib/api';
import { useStoredState } from '../lib/hooks';
import { keys, queryClient } from '../lib/queries';
import { useSession } from '../lib/session';

interface WalkthroughState {
  submissionId: string;
  steps: WalkthroughStep[];
  done: number;
  total: number;
  /** The step that a person opened, until it is done. After that the first one that is not. Null when all are done. */
  current: WalkthroughStep | null;
  /** The list to choose from, or only the current step while somebody works on it. */
  view: 'closed' | 'list' | 'step';
  open: () => void;
  begin: (step: WalkthroughStep) => void;
  close: () => void;
  report: (step: string) => void;
}

const WalkthroughContext = createContext<WalkthroughState | null>(null);

export function useWalkthrough(): WalkthroughState {
  const state = useContext(WalkthroughContext);
  if (!state) throw new Error('useWalkthrough must be used inside WalkthroughProvider');
  return state;
}

/** Progress comes from recorded activity on the walkthrough submission, not from clicks on the panel. */
export function WalkthroughProvider({ children }: { children: ReactNode }) {
  const { data } = useSession();
  const [view, setView] = useStoredState<WalkthroughState['view']>('walkthrough', 'closed');
  const [begun, setBegun] = useState<string | null>(null);
  const { steps, submissionId } = data.walkthrough;
  const done = steps.filter((s) => s.done).length;

  // After a workspace reset the walkthrough starts again at the first step.
  const before = useRef(done);
  useEffect(() => {
    if (done < before.current) setBegun(null);
    before.current = done;
  }, [done]);

  const value = useMemo<WalkthroughState>(() => ({
    submissionId,
    steps,
    done,
    total: steps.length,
    current: steps.find((s) => s.id === begun && !s.done) ?? steps.find((s) => !s.done) ?? null,
    view,
    open: () => setView('list'),
    begin: (step) => { setBegun(step.id); setView('step'); },
    close: () => setView('closed'),
    report: (step) => {
      if (steps.find((s) => s.id === step)?.done !== false) return;
      void api.post(`/api/walkthrough/${step}`).then(() => queryClient.invalidateQueries({ queryKey: keys.bootstrap })).catch(() => undefined);
    },
  }), [submissionId, steps, done, begun, view, setView]);

  const isOnSubmission = useMatch('/submissions/:id')?.params.id === submissionId;
  const { report } = value;
  useEffect(() => { if (isOnSubmission) report('open'); }, [isOnSubmission, report]);
  return <WalkthroughContext.Provider value={value}>{children}</WalkthroughContext.Provider>;
}
