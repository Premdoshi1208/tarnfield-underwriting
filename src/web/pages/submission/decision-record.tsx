import { ChevronDown, FileJson, FileText, Fingerprint } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import type { Decision, SubmissionDetail } from '../../../shared/domain';
import { formatCompactMoney, formatMoney, plural } from '../../../shared/format';
import { personById, ROLE_LABEL } from '../../../shared/people';
import { ACTION_LABEL, DECISION_PAST } from '../../../shared/workflow';
import { download, errorMessage } from '../../lib/api';
import { useSession } from '../../lib/session';
import { formatDateTimeFull } from '../../lib/time';
import { Badge } from '../../ui/badge';
import { Button } from '../../ui/button';
import { cn } from '../../ui/cn';
import { Avatar, DOC_CLASS_LABEL } from '../../ui/domain';

export function DecisionRecord({ decision, detail, compact }: { decision: Decision; detail: SubmissionDetail; compact?: boolean }) {
  const { can } = useSession();
  const [open, setOpen] = useState(false);
  const { snapshot } = decision;
  const id = detail.summary.id;
  const save = (path: string, name: string) => void download(path, name).then(() => toast.success(`${name} downloaded.`)).catch((e: unknown) => toast.error(errorMessage(e)));
  return (
    <article data-testid="decision-record" className={cn('rounded-lg border bg-surface shadow-card', compact ? 'border-line' : 'border-line-strong')}>
      <div className="px-4 py-3.5">
        <div className="flex items-start gap-3">
          <Avatar person={personById(decision.decidedBy)} size={compact ? 28 : 36} />
          <div className="min-w-0 flex-1">
            <h2 className={cn('font-semibold', compact ? 'text-base' : 'text-lg')}>{DECISION_PAST[decision.type]} by {decision.decidedByName}</h2>
            <p className="text-xs text-muted">{ROLE_LABEL[decision.decidedByRole]}{decision.authorityLimit ? `, authority ${formatCompactMoney(decision.authorityLimit)}` : ''}. {formatDateTimeFull(decision.at)}</p>
          </div>
          {decision.disagreedWithSuggestion ? <Badge tone="amber">Override</Badge> : null}
        </div>
        <p className="mt-3 text-sm whitespace-pre-wrap">{decision.reason}</p>
        {decision.overrideReason ? <p className="mt-2 rounded-md border border-amber-line bg-amber-tint px-3 py-2 text-sm"><span className="font-medium">Why the suggestion was not followed: </span>{decision.overrideReason}</p> : null}
        {decision.conditions.length ? <div className="mt-2.5"><p className="text-xs font-medium text-ink-2">Conditions</p><ul className="mt-0.5 list-disc pl-4 text-sm">{decision.conditions.map((c) => <li key={c}>{c}</li>)}</ul></div> : null}
        <p className="mt-3 text-xs text-muted">Suggestion at the time: {decision.suggestionAtDecision ? ACTION_LABEL[decision.suggestionAtDecision].toLowerCase() : 'none'}. Insured value {formatMoney(decision.tivAtDecision)}. Analysis version {snapshot.analysisVersion}, guide {snapshot.guideVersion}.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-line bg-raised px-4 py-2 last:rounded-b-lg">
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="mr-auto inline-flex items-center gap-1 rounded-xs text-xs font-medium text-teal hover:text-teal-hover"><ChevronDown size={13} aria-hidden className={cn('transition-transform', !open && '-rotate-90')} />Evidence at decision time</button>
        {!compact && can('audit.export') ? <><Button size="sm" icon={FileText} onClick={() => save(`/api/submissions/${id}/report.pdf`, `${id}-report.pdf`)} data-testid="export-pdf">Report</Button><Button size="sm" icon={FileJson} onClick={() => save(`/api/submissions/${id}/audit.json`, `${id}-audit.json`)} data-testid="export-json">Audit package</Button></> : null}
      </div>
      {open ? (
        <div className="animate-rise space-y-4 border-t border-line px-4 py-3.5 text-sm">
          <dl className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2">{snapshot.keyFacts.map((f) => <div key={f.label}><dt className="text-xs text-muted">{f.label}</dt><dd className="num">{f.display}<span className="block text-xs text-muted">{f.source}</span></dd></div>)}</dl>
          {snapshot.triggeredRules.length ? <div><p className="text-xs text-muted">Guide rules that applied</p><ul>{snapshot.triggeredRules.map((r) => <li key={r.id}><span className="ref mr-2 text-muted">{r.id}</span>{r.title}</li>)}</ul></div> : null}
          {snapshot.openIssues.length ? <div><p className="text-xs text-muted">Open at the time</p><ul>{snapshot.openIssues.map((i) => <li key={i.id}>{i.title}</li>)}</ul></div> : null}
          <div>
            <p className="text-xs text-muted">{plural(snapshot.documents.length, 'document')} on file</p>
            <ul className="mt-0.5 space-y-0.5">{snapshot.documents.map((d) => <li key={d.id} className="flex flex-wrap items-baseline justify-between gap-x-3"><span>{d.docClass ? DOC_CLASS_LABEL[d.docClass] : 'Document'} <span className="text-xs text-muted">{d.filename}</span></span><span className="ref text-xs text-muted" title={`SHA-256 ${d.sha256}`}>{d.sha256.slice(0, 12)}</span></li>)}</ul>
          </div>
          <p className="flex items-center gap-1.5 text-xs text-muted" title={snapshot.hash}><Fingerprint size={13} aria-hidden />Snapshot fingerprint <span className="ref">{snapshot.hash.slice(0, 24)}</span></p>
        </div>
      ) : null}
    </article>
  );
}
