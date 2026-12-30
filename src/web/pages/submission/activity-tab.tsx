import { CircleAlert, CircleCheck, Wrench } from 'lucide-react';
import type { AgentRun, SubmissionDetail, VerificationCheck } from '../../../shared/domain';
import { plural } from '../../../shared/format';
import { api } from '../../lib/api';
import { useDraft } from '../../lib/drafts';
import { useAnalysis, useSubmissionAction, useSubmissionEvents } from '../../lib/queries';
import { useSession } from '../../lib/session';
import { formatDateTime, formatDateTimeFull } from '../../lib/time';
import { isRunning, runSummary, RunTimeline } from '../../ui/agent-run';
import { Button } from '../../ui/button';
import { cn } from '../../ui/cn';
import { Callout, EmptyState, ErrorState, Skeleton } from '../../ui/feedback';
import { actorLabel, EventIcon } from '../../ui/events';
import { Segmented, Select, Textarea } from '../../ui/form';
import { useSubmissionView } from './view';

type Part = 'timeline' | 'agents' | 'notes';

export function ActivityTab({ detail, run }: { detail: SubmissionDetail; run: AgentRun | null }) {
  const view = useSubmissionView();
  const part: Part = view.part === 'agents' || view.part === 'notes' ? view.part : 'timeline';
  return (
    <div className="px-4 py-4 sm:px-5">
      <Segmented
        label="Activity"
        value={part}
        onChange={(p) => view.go('activity', { part: p })}
        options={[{ value: 'timeline', label: 'Audit trail' }, { value: 'agents', label: 'Agent runs' }, { value: 'notes', label: 'Notes', count: detail.notes.length }]}
      />
      <div className="mt-4">
        {part === 'timeline' ? <Timeline id={detail.summary.id} /> : part === 'agents' ? <Runs detail={detail} run={run} /> : <Notes detail={detail} />}
      </div>
    </div>
  );
}

const Loading = () => <div className="space-y-3">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-10" />)}</div>;

function Timeline({ id }: { id: string }) {
  const { data, error, refetch } = useSubmissionEvents(id);
  if (!data) return error ? <ErrorState message={error.message} onRetry={() => void refetch()} /> : <Loading />;
  if (data.events.length === 0) return <EmptyState title="No activity yet" />;
  const events = [...data.events].sort((a, b) => b.seq - a.seq);
  return (
    <>
      <p className="mb-3 text-xs text-muted">{plural(events.length, 'event')}, newest first. Entries are append-only and linked by hash, so a later edit can be detected.</p>
      <ol>
        {events.map((e, i) => (
          <li key={e.id} data-testid="event" className="relative flex gap-3 pb-3">
            {i < events.length - 1 ? <span aria-hidden className="absolute top-6 bottom-0 left-3 w-px bg-line" /> : null}
            <EventIcon category={e.category} />
            <div className="min-w-0 flex-1 pt-0.5">
              <p className={cn('text-sm', e.category === 'decision' && 'font-semibold')}>{e.summary}</p>
              <p className="text-xs text-muted"><span>{actorLabel(e)}</span>, <time dateTime={e.at} title={formatDateTimeFull(e.at)}>{formatDateTime(e.at)}</time> <span className="ref ml-1" title={`Event ${e.seq}, hash ${e.hash}`}>#{e.seq} {e.hash.slice(0, 8)}</span></p>
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}

/** Each version shows the run that produced it. A newer run without a result, or one still going on, has its own entry. */
function Runs({ detail, run }: { detail: SubmissionDetail; run: AgentRun | null }) {
  const view = useSubmissionView();
  const { summary, analysis: current, analysisVersions } = detail;
  const version = Number(view.focus) || run?.analysisVersion || current?.version || null;
  const isNewest = version === run?.analysisVersion;
  const stored = useAnalysis(summary.id, isNewest ? null : version);
  const shown = isNewest ? run : stored.data?.run;
  const analysis = version === current?.version ? current : stored.data?.analysis;
  const entries = analysisVersions.map((entry) => ({ version: entry.version, label: formatDateTime(entry.createdAt) }));
  if (run && !entries.some((entry) => entry.version === run.analysisVersion)) entries.push({ version: run.analysisVersion, label: run.status === 'failed' ? 'did not finish' : 'in progress' });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {shown ? (
          <div className="min-w-0 flex-1 basis-64">
            <p className="text-sm font-medium">{isRunning(shown) ? 'Running now' : runSummary(shown)}</p>
            <p className="text-xs text-muted">Started {formatDateTimeFull(shown.startedAt)}{shown.totals.neurons ? `, ${shown.totals.neurons.toFixed(0)} compute units` : ''}. Select an agent for its tools and models.</p>
          </div>
        ) : <span />}
        {entries.length > 1 ? <Select aria-label="Version" value={version ?? ''} onChange={(e) => view.go('activity', { part: 'agents', focus: e.target.value })}>{entries.map((entry) => <option key={entry.version} value={entry.version}>Version {entry.version}, {entry.label}</option>)}</Select> : null}
      </div>
      {shown?.status === 'failed' ? <Callout tone="danger" title={`Version ${shown.analysisVersion} could not be prepared`}>{shown.error}</Callout> : null}
      {shown ? <RunTimeline run={shown} />
        : stored.isLoading ? <Loading />
        : stored.error ? <ErrorState message={stored.error.message} onRetry={() => void stored.refetch()} />
        : <EmptyState title="No agent run yet">When the submission is prepared, each agent's tools, models, timing and hand-offs are listed here.</EmptyState>}
      {shown && analysis?.verification ? (
        <section aria-label="Verification checks">
          <h2 className="mb-1.5 text-sm font-semibold">Verification checks</h2>
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface shadow-card">{analysis.verification.checks.map((c) => <Check key={c.id} check={c} />)}</ul>
          {analysis.verification.statementsRemoved.length ? (
            <div className="mt-3"><p className="text-xs font-medium text-ink-2">Removed because the source did not support them</p><ul className="mt-1 space-y-1">{analysis.verification.statementsRemoved.map((s, i) => <li key={i} className="text-xs text-muted"><span className="line-through">{s.text}</span> {s.reason}</li>)}</ul></div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function Check({ check }: { check: VerificationCheck }) {
  const Icon = check.status === 'pass' ? CircleCheck : check.status === 'repaired' ? Wrench : CircleAlert;
  return (
    <li className="flex items-start gap-2.5 px-3.5 py-2">
      <Icon size={15} strokeWidth={1.9} className={cn('mt-0.5 shrink-0', { pass: 'text-teal', repaired: 'text-blue', warning: 'text-amber', fail: 'text-red' }[check.status])} aria-label={{ pass: 'Passed', repaired: 'Repaired', warning: 'Warning', fail: 'Failed' }[check.status]} />
      <span className="min-w-0"><span className="block text-sm">{check.label}</span><span className="block text-xs text-muted">{check.detail}</span></span>
    </li>
  );
}

function Notes({ detail }: { detail: SubmissionDetail }) {
  const { can, persona } = useSession();
  const id = detail.summary.id;
  const [text, setText] = useDraft(`${persona.id}/${id}/note`, '');
  const add = useSubmissionAction(id, () => api.post<SubmissionDetail>(`/api/submissions/${id}/notes`, { text }), { success: 'Note added.', onSuccess: () => setText('') });
  return (
    <div className="space-y-4">
      {can('submission.note') ? (
        <div>
          <Textarea aria-label="New note" rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Add context for the next person" />
          <div className="mt-2 flex justify-end"><Button disabled={!text.trim()} loading={add.isPending} onClick={() => add.mutate(undefined)}>Add note</Button></div>
        </div>
      ) : null}
      {detail.notes.length === 0 ? <p className="text-sm text-muted">No notes yet.</p> : (
        <ul className="space-y-2.5">{detail.notes.toReversed().map((n) => <li key={n.id} className="rounded-lg border border-line bg-surface px-3.5 py-2.5 shadow-card"><p className="text-sm whitespace-pre-wrap">{n.text}</p><p className="mt-1 text-xs text-muted">{n.byName}, {formatDateTime(n.at)}</p></li>)}</ul>
      )}
    </div>
  );
}
