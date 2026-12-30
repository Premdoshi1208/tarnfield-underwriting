/** Which part of the submission is open. Lives in the URL so links, back and refresh behave. */
import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

export const VIEWS = ['briefing', 'changes', 'issues', 'details', 'guide', 'broker', 'decision', 'activity'] as const;
export type View = (typeof VIEWS)[number];
export type DetailView = 'facts' | 'locations' | 'claims';

interface ViewState {
  view: View;
  part: string | null;
  focus: string | null;
  go: (view: View, options?: { part?: string; focus?: string }) => void;
}

const ViewContext = createContext<ViewState | null>(null);

export function ViewProvider({ children }: { children: ReactNode }) {
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab');
  const view = (VIEWS as readonly string[]).includes(raw ?? '') ? (raw as View) : 'briefing';
  const go = useCallback<ViewState['go']>((next, options = {}) => {
    const p = new URLSearchParams();
    if (next !== 'briefing') p.set('tab', next);
    if (options.part) p.set('part', options.part);
    if (options.focus) p.set('focus', options.focus);
    setParams(p, { replace: false, preventScrollReset: true });
  }, [setParams]);
  const value = useMemo(() => ({ view, part: params.get('part'), focus: params.get('focus'), go }), [view, params, go]);
  return <ViewContext.Provider value={value}>{children}</ViewContext.Provider>;
}

export function useSubmissionView(): ViewState {
  const state = useContext(ViewContext);
  if (!state) throw new Error('useSubmissionView must be used inside ViewProvider');
  return state;
}
