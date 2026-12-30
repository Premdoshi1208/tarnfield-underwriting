import { ArrowRight, Check, ChevronDown, CircleCheck, Pencil } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Analysis, Issue, SubmissionDetail } from '../../../shared/domain';
import { plural } from '../../../shared/format';
import { isDecided } from '../../../shared/workflow';
import { useSession } from '../../lib/session';
import { useWalkthrough } from '../../shell/walkthrough';
import { Badge } from '../../ui/badge';
import { Button } from '../../ui/button';
import { cn } from '../../ui/cn';
import { ISSUE_META, SEVERITY_LABEL } from '../../ui/domain';
import { EmptyState } from '../../ui/feedback';
import { AcceptDialog } from './accept-dialog';
import type { Correctable } from './correctable';
import { CorrectionDialog } from './correction-dialog';
import { Sources } from './evidence';
import { correctableForIssue, rowsForIssue } from './issue-target';
import { resolutionNote } from './resolution';
import { useSubmissionView } from './view';

const RANK = { blocking: 0, material: 1, minor: 2 } as const;

export function IssuesTab({ detail }: { detail: SubmissionDetail }) {
  const { analysis } = detail;
  const { report, submissionId } = useWalkthrough();
  const [target, setTarget] = useState<Correctable | null>(null);
  const [accepting, setAccepting] = useState<Issue | null>(null);
  useEffect(() => { if (analysis && submissionId === detail.summary.id) report('issues'); }, [analysis, report, submissionId, detail.summary.id]);
  if (!analysis) return <EmptyState title="Nothing to check yet">Issues appear once the submission has been prepared.</EmptyState>;

  const open = analysis.issues.filter((i) => i.status === 'open').sort((a, b) => RANK[a.severity] - RANK[b.severity]);
  const closed = analysis.issues.filter((i) => i.status !== 'open');
  const blocking = open.filter((i) => i.severity === 'blocking').length;
  return (
    <div className="space-y-4 px-4 py-4 sm:px-5">
      <p className="text-sm text-ink-2">
        {open.length === 0 ? 'Nothing is open on this submission.' : blocking > 0 ? <><span className="font-medium text-ink">{plural(blocking, 'item')} must be settled</span> before this file can move to a quote, referral or decline.</> : <><span className="font-medium text-ink">Nothing blocks a decision.</span> These items should be read first.</>}
      </p>
      {open.length === 0 ? <EmptyState icon={CircleCheck} title="No open issues">Every required item is on file and the documents agree.</EmptyState> : null}
      {open.map((issue) => <IssueCard key={issue.id} issue={issue} analysis={analysis} detail={detail} onCorrect={setTarget} onAccept={setAccepting} />)}
      {closed.length > 0 ? <ClosedIssues issues={closed} /> : null}
      <CorrectionDialog detail={detail} target={target} onClose={() => setTarget(null)} />
      {accepting ? <AcceptDialog detail={detail} issue={accepting} onClose={() => setAccepting(null)} /> : null}
    </div>
  );
}

function IssueCard({ issue, analysis, detail, onCorrect, onAccept }: { issue: Issue; analysis: Analysis; detail: SubmissionDetail; onCorrect: (target: Correctable) => void; onAccept: (issue: Issue) => void }) {
  const { can } = useSession();
  const view = useSubmissionView();
  const card = useRef<HTMLElement>(null);
  const focused = view.focus === issue.id;
  const meta = ISSUE_META[issue.kind];
  const Icon = meta.icon;
  const editable = !isDecided(detail.summary.status) && detail.summary.status !== 'processing';
  const target = correctableForIssue(issue, analysis);
  const place = rowsForIssue(issue, analysis);
  const inDraft = analysis.brokerDraft?.issueIds.includes(issue.id);
  useEffect(() => { if (focused) card.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [focused]);

  return (
    <article ref={card} data-testid="issue" data-issue={issue.id} className={cn('rounded-lg border bg-surface shadow-card', focused ? 'border-teal ring-2 ring-teal/20' : 'border-line')}>
      <div className="flex items-start gap-3 px-4 pt-3.5 pb-3">
        <Icon size={17} strokeWidth={1.9} aria-hidden className={cn('mt-0.5 shrink-0', { missing: 'text-amber', conflict: 'text-red', uncertain: 'text-blue', attention: 'text-ink-2' }[issue.kind])} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-base font-semibold">{issue.title}</h2>
            <Badge tone={issue.severity === 'blocking' ? meta.tone : 'outline'}>{issue.severity === 'blocking' ? SEVERITY_LABEL.blocking : meta.label}</Badge>
          </div>
          <p className="mt-1 text-sm text-ink-2">{issue.detail}</p>
          {issue.values.length > 0 ? (
            <dl className="mt-3 grid gap-2 sm:grid-cols-2">
              {issue.values.map((v, i) => (
                <div key={i} className="rounded-md border border-line bg-raised px-3 py-2">
                  <dt className="text-xs text-muted">{v.label}</dt>
                  <dd className="mt-0.5 flex flex-wrap items-center justify-between gap-2"><span className="num text-base font-semibold break-words">{v.display}</span>{v.source ? <Sources refs={[v.source]} label={v.label} /> : null}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            {issue.values.length === 0 && issue.evidence.length > 0 ? <Sources refs={issue.evidence} label={issue.title} withFile max={4} /> : null}
            {issue.ruleIds.map((id) => <button key={id} type="button" onClick={() => view.go('guide', { focus: id })} className="ref rounded-xs text-muted underline decoration-line-strong underline-offset-2 hover:text-teal">{id}</button>)}
            {issue.detectedBy === 'model' && issue.probability !== undefined ? <span className="num text-2xs text-muted">Model judgment, {Math.round(issue.probability * 100)}%</span> : null}
          </div>
        </div>
      </div>
      <footer className="flex flex-wrap items-center gap-2 rounded-b-lg border-t border-line bg-raised px-4 py-2">
        {inDraft ? <button type="button" onClick={() => view.go('broker')} className="mr-auto inline-flex items-center gap-1.5 rounded-xs text-xs text-muted hover:text-teal"><Check size={13} aria-hidden />{detail.summary.status === 'awaiting_broker' ? 'Asked for in the broker request' : 'Included in the broker request'}</button> : <span className="mr-auto text-xs text-muted">{issue.brokerAsk ? 'Not in the broker request yet' : 'Internal check, not sent to the broker'}</span>}
        {editable && can('issue.accept') ? <Button size="sm" onClick={() => onAccept(issue)}>Accept with a note</Button> : null}
        {place ? <Button size="sm" iconRight={ArrowRight} onClick={() => view.go('details', { part: place.part, focus: place.rows.join(',') })}>Go to {place.part}</Button> : null}
        {editable && target && can('fact.correct') ? <Button size="sm" icon={Pencil} onClick={() => onCorrect(target)}>{target.value === null ? 'Enter value' : 'Correct value'}</Button> : null}
      </footer>
    </article>
  );
}

function ClosedIssues({ issues }: { issues: Issue[] }) {
  const [open, setOpen] = useState(false);
  return (
    <section>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex items-center gap-1.5 rounded-xs text-sm font-medium text-ink-2 hover:text-ink"><ChevronDown size={14} aria-hidden className={cn('transition-transform', !open && '-rotate-90')} />Settled ({issues.length})</button>
      {open ? (
        <ul className="mt-2 divide-y divide-line rounded-lg border border-line bg-surface">
          {issues.map((i) => (
            <li key={i.id} className="px-4 py-2.5 text-sm">
              <p className="flex items-center gap-2 font-medium"><CircleCheck size={14} className="text-teal" aria-hidden />{i.title}</p>
              {i.resolution ? <p className="mt-0.5 pl-5.5 text-xs text-muted">{resolutionNote(i.resolution)}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
