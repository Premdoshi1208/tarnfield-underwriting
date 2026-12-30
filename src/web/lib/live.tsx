import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { LiveMessage, RunResponse, SubmissionsResponse } from '../../shared/api';
import type { AgentRun } from '../../shared/domain';
import { api } from './api';
import { clearDrafts } from './drafts';
import { keys, queryClient, refreshLists } from './queries';

interface LiveState { connected: boolean; runs: Record<string, AgentRun> }

const LiveContext = createContext<LiveState>({ connected: false, runs: {} });

const isActive = (r: AgentRun) => r.status === 'queued' || r.status === 'running';

const isPreparingAny = () => queryClient.getQueryData<SubmissionsResponse>(keys.submissions)?.submissions.some((s) => s.status === 'processing') ?? false;

/**
 * Pushes from the workspace. The socket only accelerates updates. While it is
 * unavailable, active runs and the lists that show them are polled, and once it
 * is back everything is refreshed, because messages were missed in between.
 */
export function LiveProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const [connected, setConnected] = useState(false);
  const [runs, setRuns] = useState<Record<string, AgentRun>>({});
  const retry = useRef(0);

  const receiveRun = (run: AgentRun) => {
    setRuns((prev) => ({ ...prev, [run.submissionId]: run }));
    if (!isActive(run)) {
      void queryClient.invalidateQueries({ queryKey: keys.submission(run.submissionId) });
      refreshLists();
    }
  };

  useEffect(() => {
    if (!enabled) return;
    let socket: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let closed = false;
    const connect = () => {
      const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
      socket = new WebSocket(`${scheme}://${location.host}/api/live`);
      socket.onopen = () => {
        if (retry.current > 0) void queryClient.invalidateQueries();
        retry.current = 0;
        setConnected(true);
      };
      socket.onmessage = (event) => {
        const msg = JSON.parse(String(event.data)) as LiveMessage;
        if (msg.type === 'run') receiveRun(msg.run);
        else if (msg.type === 'submission') {
          void queryClient.invalidateQueries({ queryKey: keys.submission(msg.id) });
          refreshLists();
        } else if (msg.type === 'reset') {
          setRuns({});
          clearDrafts();
          void queryClient.invalidateQueries();
        }
      };
      socket.onclose = () => {
        setConnected(false);
        if (closed) return;
        retry.current += 1;
        timer = setTimeout(connect, Math.min(30_000, 1_000 * 2 ** retry.current));
      };
    };
    // On the next tick, so that a provider that is removed straight away never opens a socket.
    timer = setTimeout(connect);
    return () => { closed = true; clearTimeout(timer); socket?.close(); };
  }, [enabled]);

  useEffect(() => {
    if (connected) return;
    const timer = setInterval(() => { if (isPreparingAny()) refreshLists(); }, 4_000);
    return () => clearInterval(timer);
  }, [connected]);

  const value = useMemo(() => ({ connected, runs }), [connected, runs]);
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

export const useLive = () => useContext(LiveContext);

/** Current run for a submission: pushed over the socket, or polled while it is active. */
export function useRun(submissionId: string, initial: AgentRun | null): AgentRun | null {
  const { runs, connected } = useLive();
  const [polled, setPolled] = useState<AgentRun | null>(null);
  const pushed = runs[submissionId] ?? null;
  const newest = [initial, polled, pushed].filter((r): r is AgentRun => r !== null).sort((a, b) => a.analysisVersion - b.analysisVersion || progress(a) - progress(b)).at(-1) ?? null;
  const active = newest ? isActive(newest) : false;

  useEffect(() => {
    if (!active) return;
    let stop = false;
    const timer = setInterval(async () => {
      try {
        const { run } = await api.get<RunResponse>(`/api/submissions/${submissionId}/run`);
        if (stop || !run) return;
        setPolled(run);
        if (!isActive(run)) {
          void queryClient.invalidateQueries({ queryKey: keys.submission(submissionId) });
          refreshLists();
        }
      } catch {
        // The next tick tries again; the page already shows the last known progress.
      }
    }, connected ? 5_000 : 1_500);
    return () => { stop = true; clearInterval(timer); };
  }, [active, connected, submissionId]);

  return newest;
}

function progress(run: AgentRun): number {
  const done = run.steps.filter((s) => s.status === 'complete' || s.status === 'failed' || s.status === 'skipped').length;
  return (isActive(run) ? 0 : 1000) + done * 10 + run.totals.modelCalls + run.totals.toolCalls;
}
