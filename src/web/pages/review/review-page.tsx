import { ArrowRight, ClipboardCheck, Gavel } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router';
import type { CitedStatement, SubmissionDetail, SubmissionSummary } from '../../../shared/domain';
import { formatCompactMoney, formatDate, formatMoney, plural } from '../../../shared/format';
import { AUTHORITY, personName } from '../../../shared/people';
import { useAddressParams } from '../../lib/address';
import { useMediaQuery, useNow, usePageTitle } from '../../lib/hooks';
import { sortSubmissions } from '../../lib/inbox';
import { useSubmission, useSubmissions } from '../../lib/queries';
import { useSession } from '../../lib/session';
import { Badge } from '../../ui/badge';
import { Button } from '../../ui/button';
import { cn } from '../../ui/cn';
import { ACTION_META, AiMark, EFFECT_META, IssueSummary, Money, PersonTag, StatusPill, SubmissionName, SuggestionTag } from '../../ui/domain';
import { EmptyState, ErrorState, Skeleton } from '../../ui/feedback';
import { Segmented } from '../../ui/form';
import { Page, PageHeader, Panel } from '../../ui/panel';
import { Due } from '../overview/overview-page';

type Queue = 'mine' | 'ready' | 'referred';
const QUEUE_LABEL: Record<Queue, string> = { mine: 'For you', ready: 'All ready', referred: 'Referrals' };

/** Triage for underwriters: the queue on the left, the prepared briefing on the right. */
export function ReviewPage() {
  usePageTitle('Underwriting review');
  const { persona } = useSession();
  const { data, error, refetch } = useSubmissions();
  const now = useNow();
  const wide = useMediaQuery('(min-width: 1024px)');
  const [params, change] = useAddressParams();
  const waiting = useMemo(() => (data?.submissions ?? []).filter((s) => s.status === 'ready' || s.status === 'referred'), [data]);
  if (error && !data) return <ErrorState className="py-24" message={error.message} onRetry={() => void refetch()} />;

  const queues: Record<Queue, SubmissionSummary[]> = {
    mine: persona.role === 'senior_underwriter' ? waiting.filter((s) => s.status === 'referred' || s.underwriterId === persona.id) : waiting.filter((s) => s.underwriterId === persona.id && s.status === 'ready'),
    ready: waiting.filter((s) => s.status === 'ready'),
    referred: waiting.filter((s) => s.status === 'referred'),
  };
  const decides = persona.role === 'underwriter' || persona.role === 'senior_underwriter';
  const offered: Queue[] = decides ? ['mine', 'ready', 'referred'] : ['ready', 'referred'];
  const named = params.get('id');
  const holdsNamed = (q: Queue) => queues[q].some((s) => s.id === named);
  const chosen = offered.find((q) => q === params.get('queue')) ?? offered[0]!;
  // A link that names a file opens it, also when it waits in another queue.
  const queue = holdsNamed(chosen) ? chosen : (offered.find(holdsNamed) ?? chosen);
  const rows = sortSubmissions(queues[queue], 'priority', 'asc', now);
  const selected = rows.find((s) => s.id === named) ?? rows[0];

  return (
    <Page wide>
      <PageHeader
        title="Underwriting review"
        description={decides ? 'Prepared submissions with their briefing. Read here, then open the file to check the evidence and decide.' : 'Prepared submissions waiting for an underwriter. Your role can read them.'}
        actions={<Segmented label="Queue" value={queue} onChange={(q) => change({ queue: q, id: null })} options={offered.map((q) => ({ value: q, label: QUEUE_LABEL[q], count: queues[q].length }))} />}
      />
      {!data ? <div className="grid gap-5 lg:grid-cols-[360px_1fr]"><Skeleton className="h-[520px]" /><Skeleton className="h-[520px]" /></div>
        : rows.length === 0 ? <Panel><EmptyState icon={ClipboardCheck} title="Nothing is waiting in this queue">{queue === 'mine' ? 'Files appear here when an assistant completes them. The other queues show the rest of the team.' : 'Prepared files appear here as soon as nothing blocks them.'}</EmptyState></Panel>
        : (
          <div className="grid items-start gap-5 lg:grid-cols-[350px_minmax(0,1fr)]">
            <ul aria-label="Queue" className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface shadow-card">
              {rows.map((s) => {
                const active = wide && s.id === selected?.id;
                const body = (
                  <>
                    <span className="flex items-start justify-between gap-3"><span className="min-w-0"><span className="block truncate font-medium"><SubmissionName of={s} /></span><span className="block truncate text-xs text-muted"><span className="ref">{s.id}</span> · {s.broker.company}</span></span><Due s={s} now={now} /></span>
                    <span className="mt-1.5 flex items-center justify-between gap-3"><SuggestionTag action={s.suggestion} className="text-xs" /><Money value={s.tiv} compact className="text-xs font-medium" /></span>
                  </>
                );
                return <li key={s.id}>{wide ? <button type="button" aria-current={active ? 'true' : undefined} data-testid="review-row" onClick={() => change({ queue, id: s.id })} className={cn('relative block w-full px-4 py-2.5 text-left outline-offset-[-2px] transition-colors hover:bg-raised', active && 'bg-teal-tint/60 before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-teal hover:bg-teal-tint/60')}>{body}</button> : <Link to={`/submissions/${s.id}`} className="block px-4 py-2.5">{body}</Link>}</li>;
              })}
            </ul>
            {wide && selected ? <Preview key={selected.id} id={selected.id} /> : null}
          </div>
        )}
    </Page>
  );
}

function Preview({ id }: { id: string }) {
  const { data, error, refetch } = useSubmission(id);
  if (error && !data) return <Panel><ErrorState message={error.message} onRetry={() => void refetch()} /></Panel>;
  if (!data) return <Panel className="space-y-4 p-5"><Skeleton className="h-7 w-72" /><Skeleton className="h-24" /><Skeleton className="h-44" /></Panel>;
  return <Briefing detail={data} />;
}

function Briefing({ detail }: { detail: SubmissionDetail }) {
  const { summary, analysis, allowedDecisions } = detail;
  const canDecide = allowedDecisions.some((d) => d.allowed);
  const rec = analysis?.recommendation;
  const briefing = analysis?.briefing;
  const triggered = analysis?.rules.filter((r) => r.outcome === 'triggered' && r.effect !== 'eligible') ?? [];
  const largest = analysis?.totals.largestLocation;
  const losses = analysis?.losses.stats;
  return (
    <Panel data-testid="review-preview">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 border-b border-line px-5 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5"><h2 className="text-xl font-semibold"><SubmissionName of={summary} /></h2><StatusPill status={summary.status} /></div>
          <p className="mt-0.5 text-sm text-muted">{[summary.industry, summary.headquarters].filter(Boolean).join(', ')}. From {summary.broker.company}. Prepared for {personName(summary.underwriterId, 'the next underwriter')}.</p>
        </div>
        <div className="flex gap-2"><Button asChild><Link to={`/submissions/${summary.id}`}>Open file<ArrowRight size={14} aria-hidden /></Link></Button>{canDecide ? <Button variant="primary" asChild><Link to={`/submissions/${summary.id}?tab=decision`}><Gavel size={14} aria-hidden />Decide</Link></Button> : null}</div>
      </header>

      <div className="grid gap-px border-b border-line bg-line md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="bg-surface px-5 py-3"><AuthorityBar tiv={summary.tiv} /></div>
        <Fact label="Largest location" value={largest ? formatMoney(largest.total) : 'Not known'} note={largest?.name ?? ''} />
        <Fact label="Five-year losses" value={losses ? (losses.fiveYearCount === 0 ? 'None reported' : formatMoney(losses.fiveYearIncurred)) : 'Not known'} note={losses?.fiveYearCount ? `${plural(losses.fiveYearCount, 'claim')}, ${losses.openCount ? `${losses.openCount} open` : 'all closed'}` : ''} />
        <Fact label="Effective" value={summary.effectiveDate ? formatDate(summary.effectiveDate, 'short') : 'Not known'} note={summary.coverageLines.join(', ')} />
      </div>

      <div className="space-y-5 px-5 py-4">
        {rec ? (
          <section>
            <div className="flex items-center gap-2"><SuggestionIcon action={rec.action} /><h3 className="text-lg font-semibold">{ACTION_META[rec.action].label}</h3><span className="ml-auto"><AiMark /></span></div>
            <p className="mt-1 text-base text-ink-2">{rec.summary}</p>
          </section>
        ) : <p className="text-sm text-muted">No suggestion is available. Review the evidence by hand.</p>}

        {triggered.length ? <section><h3 className="mb-1.5 text-sm font-semibold">Guide rules that apply</h3><ul className="space-y-1.5">{triggered.map((r) => <li key={r.ruleId} className="flex items-start gap-2.5 text-sm"><span className="ref mt-px w-12 shrink-0 text-muted">{r.ruleId}</span><span className="min-w-0 flex-1"><span className="font-medium">{r.title}</span><span className="block text-xs text-muted">{r.explanation}</span></span><Badge tone={EFFECT_META[r.effect].tone}>{EFFECT_META[r.effect].label}</Badge></li>)}</ul></section> : null}

        {briefing ? (
          <section aria-label="Briefing">
            <h3 className="mb-1 text-sm font-semibold">{briefing.headline}</h3>
            <Lines label="Overview" items={briefing.overview} />
            <Lines label="Exposure" items={briefing.exposure} />
            <Lines label="Loss history" items={briefing.claims} />
            <Lines label="In favor" items={briefing.positives} />
            <Lines label="Concerns" items={briefing.concerns} />
          </section>
        ) : null}
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-3 rounded-b-lg border-t border-line bg-raised px-5 py-2.5 text-xs text-muted">
        <span className="flex items-center gap-2">Open items: <IssueSummary issues={summary.issues} checked={summary.analysisVersion > 0} /></span>
        <span className="flex items-center gap-1.5">Prepared with <PersonTag id={summary.assistantId} size={18} /></span>
      </footer>
    </Panel>
  );
}

function SuggestionIcon({ action }: { action: NonNullable<SubmissionSummary['suggestion']> }) {
  const meta = ACTION_META[action];
  const Icon = meta.icon;
  return <Icon size={19} strokeWidth={2} aria-hidden className={{ teal: 'text-teal', blue: 'text-blue', red: 'text-red', amber: 'text-amber' }[meta.tone as 'teal' | 'blue' | 'red' | 'amber']} />;
}

function Fact({ label, value, note }: { label: string; value: string; note: string }) {
  return <div className="bg-surface px-5 py-3"><p className="text-xs text-muted">{label}</p><p className="num mt-0.5 text-base font-semibold">{value}</p><p className="truncate text-xs text-muted" title={note}>{note}</p></div>;
}

function Lines({ label, items }: { label: string; items: CitedStatement[] }) {
  if (items.length === 0) return null;
  return <div className="grid gap-x-4 border-t border-line py-2 md:grid-cols-[92px_minmax(0,1fr)]"><p className="text-xs leading-5.5 text-muted">{label}</p><p className="text-base">{items.map((s) => s.text).join(' ')}</p></div>;
}

/** Insured value against the two authority limits. */
export function AuthorityBar({ tiv }: { tiv: number | null }) {
  const max = Math.max(AUTHORITY.senior_underwriter, tiv ?? 0) * 1.04;
  const over = tiv !== null && tiv > AUTHORITY.underwriter;
  const mark = (AUTHORITY.underwriter / max) * 100;
  return (
    <div>
      <p className="text-xs text-muted">Total insured value</p>
      <p className="num mt-0.5 text-base font-semibold">{formatMoney(tiv)}</p>
      <div className="relative mt-1.5 h-2 rounded-full bg-sunken" role="img" aria-label={tiv === null ? 'Insured value unknown' : `${formatCompactMoney(tiv)} is ${over ? 'above' : 'within'} the ${formatCompactMoney(AUTHORITY.underwriter)} underwriter authority`}>
        <span className={cn('absolute inset-y-0 left-0 rounded-full', over ? 'bg-chart-3' : 'bg-chart-1')} style={{ width: `${((tiv ?? 0) / max) * 100}%` }} />
        <span className="absolute -inset-y-1 w-0.5 rounded-full bg-navy" style={{ left: `${mark}%` }} />
      </div>
      <p className="mt-1 text-2xs text-muted">{tiv === null ? 'Authority cannot be checked' : over ? `Above ${formatCompactMoney(AUTHORITY.underwriter)}, needs senior authority` : `Within ${formatCompactMoney(AUTHORITY.underwriter)} underwriter authority`}</p>
    </div>
  );
}
