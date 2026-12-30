import { ArrowRight, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import type { Metrics, SubmissionStatus, SubmissionSummary } from '../../../shared/domain';
import { formatCompactMoney, formatDuration, plural } from '../../../shared/format';
import { personById } from '../../../shared/people';
import { isOpen } from '../../../shared/workflow';
import { useNow, usePageTitle } from '../../lib/hooks';
import { attentionReason, inboxLink, urgency, type InboxView } from '../../lib/inbox';
import { useMetrics, useSubmissions } from '../../lib/queries';
import { useSession } from '../../lib/session';
import { dueLabel, dueState } from '../../lib/time';
import { useWalkthrough } from '../../shell/walkthrough';
import { Button } from '../../ui/button';
import { BarList, ChartPanel, SourceTag, type Source } from '../../ui/chart';
import { cn } from '../../ui/cn';
import { Avatar, Money, StatusPill, SubmissionName, SuggestionTag } from '../../ui/domain';
import { ErrorState, Skeleton } from '../../ui/feedback';
import { Page, PageHeader, Panel, PanelHeader } from '../../ui/panel';
import { Table, TableCaption, TableWrap, Td, Th, Tr } from '../../ui/table';
import { AgeOfOpenWork, UnderwriterWorkload } from '../../ui/work-charts';

const STAGES: Array<{ label: string; view: InboxView; statuses: SubmissionStatus[] }> = [
  { label: 'New', view: 'new', statuses: ['received'] },
  { label: 'Processing', view: 'processing', statuses: ['processing'] },
  { label: 'Incomplete', view: 'incomplete', statuses: ['needs_info', 'awaiting_broker', 'returned', 'failed'] },
  { label: 'Ready for review', view: 'ready', statuses: ['ready'] },
  { label: 'Referred', view: 'referred', statuses: ['referred'] },
  { label: 'Decided', view: 'decided', statuses: ['quoted', 'declined'] },
];

const today = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

export function OverviewPage() {
  usePageTitle('Overview');
  const { data: list, error, refetch } = useSubmissions();
  const { data: metrics, error: metricsError, refetch: refetchMetrics } = useMetrics();
  const now = useNow();
  const { persona } = useSession();
  const walkthrough = useWalkthrough();
  if (error && !list) return <ErrorState className="py-24" message={error.message} onRetry={() => void refetch()} />;
  if (!list) return <Page><Skeleton className="h-10 w-64" /><Skeleton className="h-24" /><div className="grid gap-5 lg:grid-cols-3"><Skeleton className="h-96 lg:col-span-2" /><Skeleton className="h-96" /></div></Page>;

  const rows = list.submissions;
  return (
    <Page>
      <PageHeader
        title={today.format(now)}
        description={<>{persona.name.split(' ')[0]}, <Deadlines rows={rows} now={now} /></>}
        actions={walkthrough.done === 0 ? <Button variant="quiet" iconRight={ArrowRight} onClick={walkthrough.open}>Take the two-minute walkthrough</Button> : null}
      />
      <Pipeline rows={rows} />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_330px]">
        <Attention rows={rows} now={now} />
        {metrics ? <Figures metrics={metrics} rows={rows} /> : metricsError ? <Panel className="self-start"><ErrorState message={metricsError.message} onRetry={() => void refetchMetrics()} /></Panel> : <Skeleton className="h-96" />}
      </div>
      <div className="grid gap-5 lg:grid-cols-2 xl:grid-cols-3">{metrics ? <Breakdowns metrics={metrics} /> : metricsError ? null : [1, 2, 3].map((i) => <Skeleton key={i} className="h-64" />)}</div>
    </Page>
  );
}

/** Each count opens its list. */
function Deadlines({ rows, now }: { rows: SubmissionSummary[]; now: Date }) {
  const overdue = rows.filter((s) => dueState(s, now) === 'overdue').length;
  const soon = rows.filter((s) => dueState(s, now) === 'soon').length;
  const late = <Link to={inboxLink({ view: 'overdue' })} className="font-medium text-red underline decoration-red-line underline-offset-3 hover:decoration-red">{plural(overdue, 'response is', 'responses are')} overdue</Link>;
  const next = <Link to={inboxLink({ view: 'soon' })} className="font-medium text-amber underline decoration-amber-line underline-offset-3 hover:decoration-amber">{overdue > 0 ? plural(soon, 'more is', 'more are') : plural(soon, 'response is', 'responses are')} due within a business day</Link>;
  if (overdue > 0 && soon > 0) return <>{late} and {next}.</>;
  if (overdue > 0) return <>{late}. No other is due within a business day.</>;
  if (soon > 0) return <>{next}. None is overdue.</>;
  return <>no response is overdue or due within a business day.</>;
}

/** Work moves left to right. Each stage opens the matching part of the inbox. */
function Pipeline({ rows }: { rows: SubmissionSummary[] }) {
  return (
    <Panel aria-label="Pipeline">
      <ol className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
        {STAGES.map((stage, i) => {
          const group = rows.filter((s) => stage.statuses.includes(s.status));
          const value = group.reduce((n, s) => n + (s.tiv ?? 0), 0);
          return (
            <li key={stage.view} className="relative border-line max-lg:odd:border-r max-lg:[&:nth-child(n+3)]:border-t sm:max-lg:border-r sm:max-lg:[&:nth-child(3)]:border-t-0 sm:max-lg:[&:nth-child(3n)]:border-r-0 lg:not-last:border-r">
              <Link to={inboxLink({ view: stage.view })} data-testid={`stage-${stage.view}`} className="block rounded-lg px-4 py-3 outline-offset-[-2px] transition-colors hover:bg-raised">
                <span className="flex items-center gap-1.5 text-xs text-muted">{stage.label}</span>
                <span className="mt-0.5 block text-2xl font-semibold text-ink">{group.length}</span>
                <span className="num block text-xs text-muted">{value > 0 ? `${formatCompactMoney(value)} insured value` : 'No value yet'}</span>
              </Link>
              {i < STAGES.length - 1 ? <ChevronRight size={14} aria-hidden className="absolute top-1/2 -right-[7.5px] z-10 hidden -translate-y-1/2 rounded-full border border-line bg-surface p-px text-faint lg:block" /> : null}
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}

function Attention({ rows, now }: { rows: SubmissionSummary[]; now: Date }) {
  const navigate = useNavigate();
  const list = rows.filter((s) => urgency(s, now) >= 20 && s.status !== 'awaiting_broker').sort((a, b) => urgency(b, now) - urgency(a, now)).slice(0, 8);
  return (
    <Panel className="min-w-0 self-start">
      <PanelHeader title="Needs a person" description="Ordered by deadline, then by what blocks the file" actions={<Button size="sm" variant="ghost" asChild><Link to="/inbox">Open inbox<ArrowRight size={13} strokeWidth={1.9} aria-hidden /></Link></Button>} />
      <TableWrap className="hidden sm:block">
        <Table>
          <TableCaption>Submissions that need attention</TableCaption>
          <thead><tr><Th className="w-full">Submission</Th><Th>Why now</Th><Th align="right">Insured value</Th><Th>Owner</Th><Th align="right">Response</Th></tr></thead>
          <tbody>
            {list.map((s) => (
              <Tr key={s.id} interactive onClick={() => void navigate(`/submissions/${s.id}`)}>
                <Td className="max-w-0 min-w-36"><Link to={`/submissions/${s.id}`} onClick={(e) => e.stopPropagation()} className="block truncate rounded-xs font-medium hover:text-teal"><SubmissionName of={s} /></Link><span className="ref text-muted">{s.id}</span></Td>
                <Td className="whitespace-nowrap"><span className="block text-ink-2">{attentionReason(s)}</span><SuggestionTag action={s.suggestion} className="text-xs text-muted" /></Td>
                <Td align="right"><Money value={s.tiv} compact /></Td>
                <Td><Owner id={s.status === 'ready' || s.status === 'referred' ? s.underwriterId : s.assistantId} /></Td>
                <Td align="right"><Due s={s} now={now} /></Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </TableWrap>
      <ul className="divide-y divide-line sm:hidden">
        {list.map((s) => <li key={s.id}><Link to={`/submissions/${s.id}`} className="block px-4 py-3"><span className="flex items-center justify-between gap-2"><span className="truncate font-medium"><SubmissionName of={s} /></span><Due s={s} now={now} /></span><span className="mt-0.5 block text-xs text-muted">{attentionReason(s)}</span><span className="mt-1.5 flex items-center gap-2"><StatusPill status={s.status} /><Money value={s.tiv} compact className="text-xs" /></span></Link></li>)}
      </ul>
    </Panel>
  );
}

/** On narrow screens the initials stand for the name, so that the deadline stays in view. */
function Owner({ id }: { id: string | null }) {
  const person = personById(id);
  const name = person?.name ?? 'Unassigned';
  return <span title={name} className="flex items-center gap-1.5 whitespace-nowrap"><Avatar person={person} size={20} /><span className={cn('max-[1400px]:sr-only', !person && 'text-muted')}>{name}</span></span>;
}

export function Due({ s, now }: { s: SubmissionSummary; now: Date }) {
  const state = dueState(s, now);
  return <span className={cn('num text-xs whitespace-nowrap', state === 'overdue' ? 'font-semibold text-red' : state === 'soon' ? 'font-medium text-amber' : 'text-muted')}>{dueLabel(s, now)}</span>;
}

function Figures({ metrics: { history, live, decisions }, rows }: { metrics: Metrics; rows: SubmissionSummary[] }) {
  const open = rows.filter((s) => isOpen(s.status));
  const waiting = open.filter((s) => s.status === 'needs_info' || s.status === 'awaiting_broker');
  return (
    <div className="space-y-5 self-start max-xl:grid max-xl:gap-5 max-xl:space-y-0 md:max-xl:grid-cols-2">
      <Panel>
        <PanelHeader title="Response and value" actions={<SourceTag kind="all" />} />
        <dl className="divide-y divide-line px-4">
          <Figure label="Average first response" value={history.averageFirstResponseDays === null ? 'No data' : `${history.averageFirstResponseDays.toFixed(1)} days`} note="Business days. The current process averages three." source="history" to="/performance" />
          <Figure label="Open insured value" value={formatCompactMoney(open.reduce((sum, s) => sum + (s.tiv ?? 0), 0))} note={plural(open.length, 'open submission')} to={inboxLink({ view: 'open' })} />
          <Figure label="Waiting for information" value={share(waiting.length, open.length)} note={`${waiting.length} of ${plural(open.length, 'open submission')}`} to={waiting.length > 0 ? inboxLink({ ids: waiting.map((s) => s.id), label: 'Waiting for information' }) : undefined} />
          <Figure label="Suggestions overridden" value={share(decisions.overridden, decisions.total)} note={`${decisions.overridden} of ${plural(decisions.total, 'decision')}`} to="/audit?tab=decisions&show=overridden" />
        </dl>
      </Panel>
      <Panel>
        <PanelHeader title="Agents in this workspace" actions={<SourceTag kind="measured" />} />
        <dl className="divide-y divide-line px-4">
          {live.medianPreparationSeconds === null
            ? <Figure label="Median preparation time" value="Not measured yet" note="Prepare a submission to measure it" to={inboxLink({ view: 'new' })} quiet />
            : <Figure label="Median preparation time" value={formatDuration(live.medianPreparationSeconds * 1000)} note={`${plural(live.runs, 'run')} you started`} to="/performance" />}
          <Figure label="Decisions" value={String(live.decisions)} note="Made by people here" to="/audit?tab=decisions" />
          <Figure label="Corrections" value={String(live.corrections)} note="Values that people replaced" to="/audit?category=evidence" />
        </dl>
      </Panel>
    </div>
  );
}

const share = (part: number, whole: number) => (whole === 0 ? 'No data' : `${Math.round((part / whole) * 100)}%`);

/** The whole row opens what is behind the figure. A figure names its source when it differs from the one of its card. */
function Figure({ label, value, note, source, quiet, to }: { label: string; value: ReactNode; note: string; source?: Source; quiet?: boolean; to: string | undefined }) {
  return (
    <div className="group relative grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 py-2.5">
      <dt className="text-sm text-ink-2">
        {to ? <Link to={to} className="rounded-xs transition-colors group-hover:text-teal after:absolute after:-inset-x-2 after:inset-y-1 after:rounded-md after:transition-colors group-hover:after:bg-navy/4">{label}</Link> : label}
        <span className="block text-xs text-muted">{note}</span>
        {source ? <span className="mt-1.5 mb-0.5 block"><SourceTag kind={source} /></span> : null}
      </dt>
      <dd className={cn('text-right font-semibold', quiet ? 'text-sm text-muted' : 'text-lg')}>{value}</dd>
    </div>
  );
}

function Breakdowns({ metrics }: { metrics: Metrics }) {
  const missing = metrics.missingItems.slice(0, 7);
  const longest = [...metrics.bottlenecks].sort((a, b) => b.averageDays - a.averageDays)[0];
  return (
    <>
      <UnderwriterWorkload workload={metrics.workload} />
      <ChartPanel title="Most often missing" description="What brokers leave out" source="all" table={{ columns: ['Item', 'Submissions'], rows: metrics.missingItems.map((m) => [m.label, m.count]) }}>
        <BarList color="bg-chart-2" labelWidth="12rem" items={missing.map((m) => ({ key: m.code, label: m.label, value: m.count, href: inboxLink({ view: 'open', issue: m.code, label: m.label }) }))} />
      </ChartPanel>
      <AgeOfOpenWork aging={metrics.aging} className="lg:max-xl:col-span-2">
        {longest ? <p className="mt-3 border-t border-line pt-3 text-xs text-ink-2">Longest wait: <Link to="/performance" className="font-medium text-ink underline decoration-line-strong underline-offset-3 hover:text-teal">{longest.label.toLowerCase()}</Link>, {longest.averageDays.toFixed(1)} business days on average.</p> : null}
      </AgeOfOpenWork>
    </>
  );
}
