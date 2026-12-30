import { ArrowRight, FileSearch, GitCompareArrows, Play, ShieldCheck } from 'lucide-react';
import type { AgentRun, Analysis, CitedStatement, SubmissionDetail } from '../../../shared/domain';
import { formatCompactMoney, plural } from '../../../shared/format';
import { personById, ROLE_LABEL } from '../../../shared/people';
import { ACTION_LABEL, isDecided } from '../../../shared/workflow';
import { useSession } from '../../lib/session';
import { formatDateTime } from '../../lib/time';
import { isRunning, runSummary, RunTimeline } from '../../ui/agent-run';
import type { Tone } from '../../ui/badge';
import { Button } from '../../ui/button';
import { cn } from '../../ui/cn';
import { ACTION_META, AiMark, ISSUE_META } from '../../ui/domain';
import { Callout, EmptyState } from '../../ui/feedback';
import { usePrepare } from './actions';
import { AskPanel } from './ask-panel';
import { CitedText } from './cited';
import { Sources } from './evidence';
import { Notice } from './notice';
import { failedRerun, versionBefore } from './versions';
import { useSubmissionView } from './view';

export function BriefingTab({ detail, run }: { detail: SubmissionDetail; run: AgentRun | null }) {
  const { analysis } = detail;
  if (!analysis) return <NotPrepared detail={detail} run={run} />;
  const { briefing } = analysis;
  return (
    <div className="space-y-5 px-4 py-4 sm:px-5">
      <Notices detail={detail} analysis={analysis} run={run} />
      <Suggestion detail={detail} analysis={analysis} />
      <OpenItems analysis={analysis} />
      {briefing ? (
        <section aria-label="Underwriting briefing">
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <h2 className="text-base font-semibold">{briefing.headline}</h2>
            <span className="shrink-0"><AiMark title="Written by a language model from the evidence below. Every sentence was checked against its source.">AI briefing</AiMark></span>
          </div>
          <Statements label="Overview" analysis={analysis} items={briefing.overview} />
          <Statements label="Exposure" analysis={analysis} items={briefing.exposure} />
          <Statements label="Loss history" analysis={analysis} items={briefing.claims} />
          <Statements label="In favor" analysis={analysis} items={briefing.positives} />
          <Statements label="Concerns" analysis={analysis} items={briefing.concerns} />
        </section>
      ) : null}
      <Provenance analysis={analysis} run={run} />
      <AskPanel submissionId={detail.summary.id} />
    </div>
  );
}

function NotPrepared({ detail, run }: { detail: SubmissionDetail; run: AgentRun | null }) {
  const { can } = useSession();
  const prepare = usePrepare(detail.summary.id);
  if (run && isRunning(run)) {
    return (
      <div className="px-4 py-4 sm:px-5">
        <h2 className="text-base font-semibold">Preparing this submission</h2>
        <p className="mt-0.5 mb-3 text-sm text-muted">Seven agents work through the documents in order. You can keep working; this page updates as each one finishes.</p>
        <RunTimeline run={run} />
      </div>
    );
  }
  const failed = run?.status === 'failed' || detail.summary.status === 'failed';
  return (
    <div className="px-4 py-4 sm:px-5">
      {failed ? <Callout tone="danger" title="Preparation did not finish" className="mb-4">{run?.error ?? 'The models could not be reached. The documents are intact.'} Try again, or read the documents by hand and ask the broker or an assistant for what is missing. A quote, decline or referral needs a finished preparation.</Callout> : null}
      <EmptyState
        icon={FileSearch}
        title={failed ? 'No briefing for this submission' : 'Not prepared yet'}
        action={can('submission.analyze') ? <Button variant="primary" icon={Play} loading={prepare.isPending} onClick={() => prepare.mutate('live')}>{failed ? 'Try again' : 'Prepare submission'}</Button> : null}
      >
        Preparation reads {plural(detail.documents.length, 'document')}, extracts the exposure and loss history with their sources, checks them against the appetite guide and writes a cited briefing. It takes well under a minute.
      </EmptyState>
      {failed && run ? <RunTimeline run={run} className="mt-4" /> : null}
    </div>
  );
}

function Notices({ detail, analysis, run }: { detail: SubmissionDetail; analysis: Analysis; run: AgentRun | null }) {
  const view = useSubmissionView();
  const { can } = useSession();
  const { analysisVersions, stale } = detail;
  const prepare = usePrepare(detail.summary.id);
  const failed = failedRerun(detail, run);
  const earlier = versionBefore(detail, analysis.version);
  const latest = analysisVersions.at(-1);
  const isOpen = !isDecided(detail.summary.status);
  const again = (label: string) => (isOpen && can('submission.analyze') ? <Button size="sm" loading={prepare.isPending} onClick={() => prepare.mutate('auto')}>{label}</Button> : null);
  return (
    <div className="space-y-2 empty:hidden">
      {failed ? (
        <Notice
          tone="danger"
          title={`Version ${failed.analysisVersion} could not be prepared`}
          actions={<>{again('Try again')}<Button size="sm" onClick={() => view.go('activity', { part: 'agents', focus: String(failed.analysisVersion) })}>See the run</Button></>}
        >
          {failed.error ?? 'Preparation stopped before it was finished.'} Version {analysis.version} stays in force.
        </Notice>
      ) : null}
      {analysis.status !== 'complete' ? (
        <Notice tone="warning" title="Part of the preparation did not finish" actions={failed ? null : again('Try again')}>
          An AI step failed. The values below were read from the documents. Review them by hand, or run it again.
        </Notice>
      ) : null}
      {stale.isStale && isOpen ? <Notice tone="warning" title="This briefing is out of date" actions={failed ? null : again('Prepare again')}>{stale.reason}</Notice> : null}
      {earlier !== null && latest && latest.trigger !== 'rerun' ? (
        <Notice tone="info" title={`Version ${analysis.version}: ${latest.triggerDetail}`} actions={<Button size="sm" icon={GitCompareArrows} onClick={() => view.go('changes')} data-testid="review-changes">Review changes</Button>}>
          Prepared {formatDateTime(analysis.createdAt)}. Version {earlier} is kept.
        </Notice>
      ) : null}
    </div>
  );
}

const LIST = new Intl.ListFormat('en-US');

const HEADER_TONE: Partial<Record<Tone, string>> = {
  teal: 'bg-teal-tint border-teal-line',
  blue: 'bg-blue-tint border-blue-line',
  amber: 'bg-amber-tint border-amber-line',
  red: 'bg-red-tint border-red-line',
};
const ICON_TONE: Partial<Record<Tone, string>> = { teal: 'text-teal', blue: 'text-blue', amber: 'text-amber', red: 'text-red' };

function Suggestion({ detail, analysis }: { detail: SubmissionDetail; analysis: Analysis }) {
  const { persona } = useSession();
  const { recommendation } = analysis;
  if (!recommendation) return null;
  const meta = ACTION_META[recommendation.action];
  const Icon = meta.icon;
  const required = recommendation.requiredAuthority;
  const underwriter = personById(detail.summary.underwriterId);
  const decider = required === 'senior_underwriter' ? 'a senior underwriter' : underwriter ? underwriter.name : 'an underwriter';
  const youDecide = persona.role === 'senior_underwriter' || (persona.role === 'underwriter' && required === 'underwriter');
  const referring = analysis.rules.filter((rule) => rule.outcome === 'triggered' && rule.effect === 'refer').map((rule) => rule.ruleId);
  const because = required === 'senior_underwriter' && referring.length > 0 ? ` under ${LIST.format(referring)}` : analysis.totals.tiv !== null ? ` for ${formatCompactMoney(analysis.totals.tiv)}` : '';
  return (
    <section aria-label="Suggested next step" data-testid="suggestion" className="overflow-hidden rounded-lg border border-line bg-surface shadow-card">
      <div className={cn('flex items-start gap-3 border-b px-4 py-3', HEADER_TONE[meta.tone])}>
        <Icon size={20} strokeWidth={2} className={cn('mt-0.5 shrink-0', ICON_TONE[meta.tone])} aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h2 className="text-lg font-semibold text-ink" data-testid="suggested-action">{meta.label}</h2>
            <span className="text-2xs font-medium text-ink-2">AI suggestion, guide {analysis.guideVersion}</span>
          </div>
          <p className="mt-0.5 text-sm text-ink-2">{recommendation.summary}</p>
        </div>
      </div>
      <div className="space-y-2 px-4 py-3">
        {recommendation.rationale.map((s) => <CitedText key={s.id} analysis={analysis} statement={s} className="text-sm" />)}
        {!recommendation.modelAgreed && recommendation.modelAction ? (
          <p className="text-xs text-muted">The model proposed "{ACTION_LABEL[recommendation.modelAction].toLowerCase()}". Open items and guide rules require "{ACTION_LABEL[recommendation.policyAction].toLowerCase()}", so that is shown.</p>
        ) : null}
        <p className="border-t border-line pt-2.5 text-xs text-ink-2">
          {isDecided(detail.summary.status) ? 'A final decision is on file.' : <><span className="font-medium text-ink">{youDecide ? 'You decide.' : `${decider.charAt(0).toUpperCase()}${decider.slice(1)} decides.`}</span> Quoting this file needs {ROLE_LABEL[required].toLowerCase()} authority{because}. Nothing is sent or recorded until a person confirms it.</>}
        </p>
      </div>
    </section>
  );
}

function OpenItems({ analysis }: { analysis: Analysis }) {
  const view = useSubmissionView();
  const open = analysis.issues.filter((i) => i.status === 'open').sort((a, b) => RANK[a.severity] - RANK[b.severity]);
  if (open.length === 0) return null;
  return (
    <section aria-label="Open items">
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <h2 className="text-base font-semibold">{plural(open.length, 'open item')}</h2>
        <button type="button" onClick={() => view.go('issues')} className="inline-flex items-center gap-1 rounded-xs text-xs font-medium text-teal hover:text-teal-hover">Work through them<ArrowRight size={12} aria-hidden /></button>
      </div>
      <ul className="divide-y divide-line rounded-lg border border-line bg-surface shadow-card">
        {open.slice(0, 5).map((issue) => {
          const meta = ISSUE_META[issue.kind];
          const Icon = meta.icon;
          return (
            <li key={issue.id} className="flex items-center gap-2.5 px-3.5 py-2">
              <Icon size={15} strokeWidth={1.9} aria-hidden className={cn('shrink-0', ICON[issue.kind])} />
              <button type="button" onClick={() => view.go('issues', { focus: issue.id })} className="min-w-0 flex-1 truncate rounded-xs text-left text-sm hover:text-teal">
                <span className="sr-only">{meta.label}: </span>{issue.title}
              </button>
              <Sources refs={issue.evidence} label={issue.title} max={2} />
            </li>
          );
        })}
      </ul>
      {open.length > 5 ? <p className="mt-1.5 text-xs text-muted">{open.length - 5} more under Issues.</p> : null}
    </section>
  );
}

const RANK = { blocking: 0, material: 1, minor: 2 } as const;
const ICON = { missing: 'text-amber', conflict: 'text-red', uncertain: 'text-blue', attention: 'text-ink-2' } as const;

function Statements({ label, analysis, items }: { label: string; analysis: Analysis; items: CitedStatement[] }) {
  if (items.length === 0) return null;
  return (
    <div className="grid gap-x-4 border-t border-line py-2.5 sm:grid-cols-[96px_minmax(0,1fr)]">
      <h3 className="pt-0.5 text-xs font-medium text-muted">{label}</h3>
      <div className="space-y-1.5">{items.map((s) => <CitedText key={s.id} analysis={analysis} statement={s} />)}</div>
    </div>
  );
}

function Provenance({ analysis, run }: { analysis: Analysis; run: AgentRun | null }) {
  const view = useSubmissionView();
  const v = analysis.verification;
  const current = run && run.id === analysis.runId ? run : null;
  if (!v && !current) return null;
  return (
    <section aria-label="How this was prepared" className="flex gap-2.5 rounded-lg border border-line bg-raised px-3.5 py-3 text-xs text-ink-2">
      <ShieldCheck size={16} strokeWidth={1.8} className="mt-0.5 shrink-0 text-teal" aria-hidden />
      <div className="min-w-0 flex-1 space-y-0.5">
        {v ? (
          <p>
            <span className="font-medium text-ink">{v.statementsSupported} of {v.statementsChecked} generated statements are supported by their cited source.</span>
            {v.statementsRemoved.length > 0 ? ` ${plural(v.statementsRemoved.length, 'statement')} could not be supported and ${v.statementsRemoved.length === 1 ? 'was' : 'were'} removed.` : ''}
          </p>
        ) : null}
        <p className="text-muted">{current ? `${runSummary(current)}. ` : ''}Prepared {formatDateTime(analysis.createdAt)}, version {analysis.version}.</p>
      </div>
      <button type="button" onClick={() => view.go('activity', { part: 'agents', focus: String(analysis.version) })} className="shrink-0 self-start rounded-xs font-medium text-teal hover:text-teal-hover">See the work</button>
    </section>
  );
}
