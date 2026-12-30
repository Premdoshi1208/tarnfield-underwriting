import { ChevronDown, ChevronRight, Copy, FileJson, FileText, Gavel, MessageSquareReply, MoreHorizontal, Play, RotateCw, ScrollText } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import type { AgentRun, SourceRef, SubmissionDetail } from '../../../shared/domain';
import { formatDate, formatMoney } from '../../../shared/format';
import { PEOPLE, personById } from '../../../shared/people';
import { isDecided } from '../../../shared/workflow';
import { api, download, errorMessage } from '../../lib/api';
import { useNow } from '../../lib/hooks';
import { useSubmissionAction } from '../../lib/queries';
import { useSession } from '../../lib/session';
import { dueLabel, dueState } from '../../lib/time';
import { isRunning } from '../../ui/agent-run';
import { Button, IconButton } from '../../ui/button';
import { cn } from '../../ui/cn';
import { Avatar, Money, PersonTag, StatusPill } from '../../ui/domain';
import { Menu, MenuItem, MenuLabel, MenuSeparator } from '../../ui/overlay';
import { usePrepare } from './actions';
import { useEvidence } from './evidence';
import { awaitsReply } from './letter';
import { useSubmissionView } from './view';

export function SubmissionHeader({ detail, run }: { detail: SubmissionDetail; run: AgentRun | null }) {
  const { summary, analysis } = detail;
  const now = useNow();
  const due = dueState(summary, now);
  const coverage = summary.coverageLines.join(', ');
  return (
    <header className="shrink-0 border-b border-line bg-surface px-4 pt-3 sm:px-5">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-xs text-muted">
            <Link to="/inbox" className="rounded-xs hover:text-ink">Inbox</Link>
            <ChevronRight size={12} aria-hidden />
            <span className="ref text-ink-2">{summary.id}</span>
          </nav>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h1 className="text-xl font-semibold text-ink">{summary.insured}</h1>
            <StatusPill status={summary.status} />
            {due !== 'none' ? <span className={cn('text-xs', due === 'overdue' ? 'font-medium text-red' : due === 'soon' ? 'font-medium text-amber' : 'text-muted')}>{dueLabel(summary, now)}</span> : null}
          </div>
        </div>
        <HeaderActions detail={detail} run={run} />
      </div>
      <dl className="scroll-slim -mx-1 mt-2.5 flex overflow-x-auto pb-2.5 [&>div]:border-l [&>div]:border-line [&>div]:px-4 [&>div:first-child]:border-l-0 [&>div:first-child]:pl-1">
        <Item label="Total insured value">{summary.tiv === null ? <Money value={null} /> : <Traced value={formatMoney(summary.tiv)} label="Total insured value" sources={analysis?.totals.tivSource} testId="header-tiv" className="num font-semibold" />}</Item>
        <Item label="Locations">{summary.locationCount === null ? NOT_KNOWN : <>{summary.locationCount}{summary.states.length ? <span className="text-muted"> in {summary.states.join(', ')}</span> : null}</>}</Item>
        <Item label="Effective">{summary.effectiveDate ? <Traced value={formatDate(summary.effectiveDate, 'short')} label="Effective date" sources={analysis?.facts.find((fact) => fact.key === 'effective_date')?.sources} testId="header-effective" /> : NOT_KNOWN}</Item>
        <Item label="Coverage" className="min-w-44 shrink">{coverage ? <span className="block truncate" title={coverage}>{coverage}</span> : NOT_KNOWN}</Item>
        <Item label="Broker"><span title={`${summary.broker.contact}, ${summary.broker.email}`}>{summary.broker.company}</span></Item>
        <Assignee detail={detail} kind="assistant" />
        <Assignee detail={detail} kind="underwriter" />
      </dl>
    </header>
  );
}

const NOT_KNOWN = <span className="text-muted">Not known</span>;

function Item({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return <div className={cn('shrink-0', className)}><dt className="text-2xs text-muted">{label}</dt><dd className="text-sm whitespace-nowrap text-ink">{children}</dd></div>;
}

/** A figure that leads to the place it was read from, when there is one. */
function Traced({ value, label, sources = [], testId, className }: { value: string; label: string; sources?: SourceRef[] | undefined; testId: string; className?: string }) {
  const evidence = useEvidence();
  const [first] = sources;
  if (!first) return <span className={className}>{value}</span>;
  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={`${label} ${value}, show the source`}
      onClick={() => evidence.open(first, label, sources)}
      className={cn('rounded-xs decoration-line-strong underline-offset-3 hover:underline', sources.some(evidence.isActive) && 'bg-amber-mark', className)}
    >
      {value}
    </button>
  );
}

function Assignee({ detail, kind }: { detail: SubmissionDetail; kind: 'assistant' | 'underwriter' }) {
  const { can } = useSession();
  const { summary } = detail;
  const field = kind === 'assistant' ? 'assistantId' : 'underwriterId';
  const current = summary[field];
  const assign = useSubmissionAction(summary.id, (id: string | null) => api.post<SubmissionDetail>(`/api/submissions/${summary.id}/assign`, { [field]: id }), { success: 'Assignment updated.' });
  const options = PEOPLE.filter((p) => (kind === 'assistant' ? p.role === 'assistant' : p.role === 'underwriter' || p.role === 'senior_underwriter'));
  const label = kind === 'assistant' ? 'Assistant' : 'Underwriter';
  if (!can('submission.assign') || isDecided(summary.status)) return <Item label={label}><PersonTag id={current} size={18} /></Item>;
  return (
    <Item label={label}>
      <Menu
        align="start"
        className="scroll-slim max-h-80 overflow-y-auto"
        trigger={<button type="button" aria-label={`${label}: ${personById(current)?.name ?? 'Unassigned'}. Change`} className="-mx-1 inline-flex items-center gap-1 rounded-sm px-1 hover:bg-sunken"><PersonTag id={current} size={18} /><ChevronDown size={12} className="text-muted" aria-hidden /></button>}
      >
        <MenuLabel>Assign {label.toLowerCase()}</MenuLabel>
        {options.map((p) => <MenuItem key={p.id} onSelect={() => assign.mutate(p.id)}><Avatar person={p} size={20} />{p.name}{p.role === 'senior_underwriter' ? <span className="ml-auto pl-3 text-xs text-muted">Senior</span> : null}</MenuItem>)}
        {current ? <><MenuSeparator /><MenuItem onSelect={() => assign.mutate(null)}>Remove assignment</MenuItem></> : null}
      </Menu>
    </Item>
  );
}

function HeaderActions({ detail, run }: { detail: SubmissionDetail; run: AgentRun | null }) {
  const { can, persona } = useSession();
  const view = useSubmissionView();
  const { summary } = detail;
  const prepare = usePrepare(summary.id);
  const running = isRunning(run) || summary.status === 'processing';
  const decided = isDecided(summary.status);
  const canPrepare = can('submission.analyze') && !decided;
  const canDecide = detail.allowedDecisions.some((d) => d.allowed);

  const save = (path: string, name: string) => download(path, name).then(() => toast.success(`${name} downloaded.`)).catch((e: unknown) => toast.error(errorMessage(e)));

  return (
    <div className="flex items-center gap-1.5">
      {canPrepare && detail.analysis ? (
        <Menu trigger={<Button icon={RotateCw} iconRight={ChevronDown} loading={running}>{running ? 'Preparing' : 'Rerun'}</Button>}>
          <MenuLabel>Prepare again</MenuLabel>
          <MenuItem disabled={running} onSelect={() => prepare.mutate('live')}><span><span className="block font-medium">Run every model live</span><span className="block text-xs text-muted">New model calls for each agent</span></span></MenuItem>
          <MenuItem disabled={running} onSelect={() => prepare.mutate('auto')}><span><span className="block font-medium">Reuse identical results</span><span className="block text-xs text-muted">Faster when nothing in a document changed</span></span></MenuItem>
        </Menu>
      ) : null}
      <Menu trigger={<IconButton icon={MoreHorizontal} label="More actions" className="border border-line-strong bg-surface shadow-card" />}>
        <MenuLabel>Export</MenuLabel>
        <MenuItem disabled={!can('audit.export')} onSelect={() => void save(`/api/submissions/${summary.id}/report.pdf`, `${summary.id}-report.pdf`)}><FileText size={15} aria-hidden />Submission report (PDF)</MenuItem>
        <MenuItem disabled={!can('audit.export')} onSelect={() => void save(`/api/submissions/${summary.id}/audit.json`, `${summary.id}-audit.json`)}><FileJson size={15} aria-hidden />Audit package (JSON)</MenuItem>
        <MenuSeparator />
        <MenuItem onSelect={() => void navigator.clipboard.writeText(window.location.href).then(() => toast.success('Link copied. It works in this browser only.'))}><Copy size={15} aria-hidden />Copy link</MenuItem>
      </Menu>
      {!detail.analysis && canPrepare ? <Button variant="primary" icon={Play} loading={running || prepare.isPending} onClick={() => prepare.mutate('live')} data-testid="prepare">{running ? 'Preparing' : 'Prepare submission'}</Button>
        : decided ? <Button icon={Gavel} onClick={() => view.go('decision')}>View decision</Button>
        : persona.role === 'compliance' ? <Button variant="primary" icon={ScrollText} onClick={() => view.go('activity')}>Audit trail</Button>
        : canDecide ? <Button variant="primary" icon={Gavel} onClick={() => view.go('decision')} data-testid="open-decision">Record decision</Button>
        : awaitsReply(detail) ? <Button variant="primary" icon={MessageSquareReply} onClick={() => view.go('broker')}>Broker reply</Button>
        : detail.analysis?.brokerDraft && summary.status === 'needs_info' ? <Button variant="primary" icon={MessageSquareReply} onClick={() => view.go('broker')} data-testid="open-broker">Review broker request</Button>
        : null}
    </div>
  );
}

