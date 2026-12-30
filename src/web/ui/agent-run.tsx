/** How a preparation run is shown everywhere: seven agents, their tools, models, timing and hand-offs. */
import { Check, ChevronDown, CircleDashed, LoaderCircle, Minus, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AgentId, AgentRun, AgentStep, ModelCallRecord, ToolName } from '../../shared/domain';
import { formatDuration, plural } from '../../shared/format';
import { formatDateTime } from '../lib/time';
import { Badge } from './badge';
import { cn } from './cn';

export const AGENT_META: Record<AgentId, { label: string; role: string }> = {
  intake: { label: 'Intake', role: 'Identifies each document and the class of business' },
  extraction: { label: 'Extraction', role: 'Reads values and records where each one was found' },
  reconciliation: { label: 'Reconciliation', role: 'Compares documents, totals and required items' },
  appetite: { label: 'Appetite and authority', role: 'Applies the current guide and authority limits' },
  briefing: { label: 'Briefing', role: 'Writes the cited underwriting summary' },
  broker: { label: 'Broker follow-up', role: 'Drafts the information request' },
  verification: { label: 'Verification', role: 'Checks every statement against its source' },
};

export const TOOL_LABEL: Record<ToolName, string> = {
  read_document: 'Read document',
  search_document: 'Search document',
  extract_spreadsheet_rows: 'Extract spreadsheet rows',
  search_appetite_guide: 'Search appetite guide',
  calculate_total_insured_value: 'Calculate total insured value',
  calculate_loss_statistics: 'Calculate loss statistics',
  check_required_documents: 'Check required documents',
  compare_cross_document_facts: 'Compare facts across documents',
  lookup_existing_policy: 'Look up existing policy',
  find_similar_submissions: 'Find similar submissions',
  retrieve_authority_limits: 'Retrieve authority limits',
  draft_broker_response: 'Draft broker message',
  validate_evidence: 'Validate evidence',
};

export const isRunning = (run: AgentRun | null): boolean => run?.status === 'queued' || run?.status === 'running';

/** "@cf/google/gemma-4-26b-a4b-it" reads as "gemma-4-26b-a4b-it". */
export const shortModel = (id: string): string => id.split('/').at(-1) ?? id;

export function runSummary(run: AgentRun): string {
  const agents = plural(run.steps.length, 'agent');
  const finished = run.steps.filter((step) => step.status === 'complete').length;
  const parts = [run.status === 'failed' ? `${finished} of ${agents} finished` : agents, plural(run.totals.modelCalls, 'model call')];
  if (run.totals.cachedCalls > 0) parts[1] += ` (${run.totals.cachedCalls} reused)`;
  parts.push(plural(run.totals.toolCalls, 'tool call'));
  if (run.durationMs !== null) parts.push(formatDuration(run.durationMs));
  return parts.join(', ');
}

/** Seconds since the step began, so a running agent shows real elapsed time. */
function Elapsed({ since }: { since: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(t); }, []);
  return <>{formatDuration(Math.max(0, now - Date.parse(since)))}</>;
}

function StepIcon({ status }: { status: AgentStep['status'] }) {
  const base = 'flex size-5 shrink-0 items-center justify-center rounded-full';
  switch (status) {
    case 'complete': return <span className={cn(base, 'bg-teal text-white')}><Check size={12} strokeWidth={3} aria-label="Complete" /></span>;
    case 'running': return <span className={cn(base, 'text-teal')}><LoaderCircle size={18} className="animate-spin" aria-label="Running" /></span>;
    case 'failed': return <span className={cn(base, 'bg-red-tint text-red')}><TriangleAlert size={12} aria-label="Failed" /></span>;
    case 'skipped': return <span className={cn(base, 'bg-slate-tint text-muted')}><Minus size={12} aria-hidden /></span>;
    default: return <span className={cn(base, 'text-faint')}><CircleDashed size={18} aria-label="Waiting" /></span>;
  }
}

export function RunTimeline({ run, className }: { run: AgentRun; className?: string }) {
  return (
    <ol className={cn('relative', className)} data-testid="run-timeline">
      {run.steps.map((step, i) => <StepRow key={step.id} step={step} last={i === run.steps.length - 1} />)}
    </ol>
  );
}

/** An agent that was left out on purpose says why. Without a reason, the run failed before its turn. */
const skippedLabel = ({ startedAt, summary }: AgentStep): string => (startedAt ? 'Not finished' : summary ? 'Not needed' : 'Not reached');

function StepRow({ step, last }: { step: AgentStep; last: boolean }) {
  const [open, setOpen] = useState(false);
  const isAhead = step.status === 'queued' || (step.status === 'skipped' && !step.summary);
  const meta = AGENT_META[step.agent];
  const detail = step.toolCalls.length + step.modelCalls.length > 0 || Boolean(step.error);
  return (
    <li data-agent={step.agent} data-status={step.status} className="relative flex gap-3 pb-1">
      {last ? null : <span aria-hidden className={cn('absolute top-6 bottom-0 left-[9.5px] w-px', step.status === 'complete' ? 'bg-teal-line' : 'bg-line')} />}
      <div className="pt-1.5"><StepIcon status={step.status} /></div>
      <div className="min-w-0 flex-1 pb-2">
        <button type="button" disabled={!detail} aria-expanded={detail ? open : undefined} onClick={() => setOpen((o) => !o)} className="flex w-full items-start gap-3 rounded-md px-1.5 py-1 text-left enabled:hover:bg-raised disabled:cursor-default">
          <span className="min-w-0 flex-1">
            <span className={cn('block text-sm font-medium', isAhead ? 'text-muted' : 'text-ink')}>{meta.label}</span>
            <span className={cn('block text-xs', step.status === 'failed' ? 'text-red' : 'text-muted')}>{step.error ?? (step.summary || (step.status === 'failed' ? 'Stopped before it was finished.' : meta.role))}</span>
          </span>
          <span className="num mt-0.5 shrink-0 text-xs text-muted">
            {step.status === 'running' && step.startedAt ? <Elapsed since={step.startedAt} /> : step.status === 'skipped' ? skippedLabel(step) : step.durationMs !== null ? formatDuration(step.durationMs) : step.status === 'queued' ? 'Waiting' : ''}
          </span>
          {detail ? <ChevronDown size={14} aria-hidden className={cn('mt-1 shrink-0 text-faint transition-transform', open && 'rotate-180')} /> : <span className="w-3.5" />}
        </button>
        {open ? <StepDetail step={step} /> : null}
      </div>
    </li>
  );
}

function StepDetail({ step }: { step: AgentStep }) {
  return (
    <div className="mt-1.5 ml-1.5 animate-rise space-y-3 rounded-md border border-line bg-raised p-3">
      {step.toolCalls.length > 0 ? (
        <div>
          <p className="eyebrow mb-1.5">Tools</p>
          <ul className="space-y-1.5">
            {step.toolCalls.map((t) => (
              <li key={t.id} className="text-xs">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="font-medium text-ink">{TOOL_LABEL[t.tool]}{t.initiatedBy === 'model' ? <span className="ml-1.5 font-normal text-muted">chosen by the model</span> : null}{t.ok ? null : <span className="ml-1.5 text-red">failed</span>}</span>
                  <span className="num shrink-0 text-muted">{formatDuration(t.durationMs)}</span>
                </span>
                <span className="block break-words text-muted">{t.input ? <span className="ref">{t.input}</span> : null}{t.input && t.output ? ' → ' : ''}{t.output}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {step.modelCalls.length > 0 ? (
        <div>
          <p className="eyebrow mb-1.5">Model calls</p>
          <ul className="space-y-1.5">{step.modelCalls.map((m) => <ModelCall key={m.id} call={m} />)}</ul>
        </div>
      ) : null}
      {step.handoff ? <p className="border-t border-line pt-2 text-xs text-ink-2"><span className="text-muted">Passed on: </span>{step.handoff}</p> : null}
    </div>
  );
}

function ModelCall({ call }: { call: ModelCallRecord }) {
  return (
    <li className="text-xs">
      <span className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-medium text-ink">{call.purpose}</span>
        <Badge tone={!call.ok ? 'red' : call.mode === 'live' ? 'teal' : 'neutral'} className="h-4 px-1" title={call.mode === 'cached' ? `The same model already answered this exact input on ${formatDateTime(call.computedAt)}. That result was reused.` : 'This model call ran during this preparation.'}>{!call.ok ? 'Failed' : call.mode === 'live' ? 'Live' : 'Reused'}</Badge>
        <span className="num ml-auto text-muted">{formatDuration(call.latencyMs)}</span>
      </span>
      <span className="num block text-muted"><span className="ref">{shortModel(call.model)}</span>, {call.inputTokens.toLocaleString('en-US')} tokens in{call.outputTokens ? `, ${call.outputTokens.toLocaleString('en-US')} out` : ''}{call.neurons ? `, ${call.neurons.toFixed(1)} units` : ''}{call.attempts > 1 ? `, ${call.attempts} attempts` : ''}</span>
      {call.error ? <span className="block text-red">{call.error}</span> : null}
    </li>
  );
}
