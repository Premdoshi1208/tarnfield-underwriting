import { RotateCcw } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Metrics } from '../../../shared/domain';
import { formatCompactMoney, formatDate, formatDuration, formatMoney, plural } from '../../../shared/format';
import { usePageTitle } from '../../lib/hooks';
import { inboxLink } from '../../lib/inbox';
import { useMetrics } from '../../lib/queries';
import { Button } from '../../ui/button';
import { BarList, ChartPanel, ChartTooltip, Legend, SourceTag } from '../../ui/chart';
import { cn } from '../../ui/cn';
import { ErrorState, Skeleton } from '../../ui/feedback';
import { Page, PageHeader, Panel, PanelHeader } from '../../ui/panel';
import { AgeOfOpenWork, UnderwriterWorkload } from '../../ui/work-charts';
import { EvaluationPanel } from './evaluation-panel';
import { DEFAULT_INPUTS, estimateImpact, HOURS_PER_ASSISTANT, type ImpactInputs } from './impact';

export function PerformancePage() {
  usePageTitle('Performance');
  const { data, error, refetch } = useMetrics();
  if (error && !data) return <ErrorState className="py-24" message={error.message} onRetry={() => void refetch()} />;
  if (!data) return <Page><Skeleton className="h-10 w-60" /><Skeleton className="h-24" /><div className="grid gap-5 lg:grid-cols-2"><Skeleton className="h-72" /><Skeleton className="h-72" /></div></Page>;
  return (
    <Page>
      <PageHeader title="Performance" description="Each figure is labeled with its source, from synthetic history to assumptions you control." />
      <Headline metrics={data} />
      <Section title="Throughput and decisions" className="lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Throughput metrics={data} />
        <Outcomes metrics={data} />
      </Section>
      <Section title="Backlog" className="lg:grid-cols-2 xl:grid-cols-3">
        <AgeOfOpenWork aging={data.aging} />
        <ChartPanel title="Time waiting by stage" description="Business days, open files" source="all" table={{ columns: ['Stage', 'Days', 'Submissions'], rows: data.bottlenecks.map((b) => [b.label, b.averageDays.toFixed(1), b.count]) }}>
          <BarList color="bg-chart-2" labelWidth="8.5rem" items={data.bottlenecks.map((b) => ({ key: b.stage, label: b.label, value: b.averageDays, display: b.averageDays.toFixed(1), note: plural(b.count, 'file') }))} />
        </ChartPanel>
        <ChartPanel title="Why files are referred" description="Rules behind referrals" source="all" className="lg:max-xl:col-span-2" table={{ columns: ['Rule', 'Submissions'], rows: data.referralReasons.map((r) => [`${r.ruleId} ${r.title}`, r.count]) }}>
          <BarList color="bg-chart-3" labelWidth="12rem" items={data.referralReasons.slice(0, 6).map((r) => ({ key: r.ruleId, label: r.title, value: r.count, title: `${r.ruleId}: ${r.title}` }))} />
        </ChartPanel>
      </Section>
      <Section title="Workload" className="lg:grid-cols-2">
        <UnderwriterWorkload workload={data.workload} show={9} />
        <ChartPanel title="Assistant workload" description="Open submissions assigned" source="all" table={{ columns: ['Assistant', 'Open'], rows: data.assistantWorkload.map((w) => [w.name, w.open]) }}>
          <BarList items={[...data.assistantWorkload].sort((a, b) => b.open - a.open).map((w) => ({ key: w.personId, label: w.name, value: w.open, href: inboxLink({ view: 'open', owner: w.personId, label: w.name }) }))} />
        </ChartPanel>
      </Section>
      <Section title="Quality and value">
        <EvaluationPanel />
        <ImpactCalculator />
      </Section>
    </Page>
  );
}

/** Groups the panels under one question, so the page reads in order. */
function Section({ title, className, children }: { title: string; className?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="pt-2">
      <p className="eyebrow mb-2.5">{title}</p>
      <div className={cn('grid gap-5', className)}>{children}</div>
    </section>
  );
}

function Headline({ metrics }: { metrics: Metrics }) {
  const { history, live } = metrics;
  const measured = live.medianPreparationSeconds !== null && live.averagePreparationSeconds !== null;
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Panel>
        <PanelHeader title="Seeded book of submissions" actions={<SourceTag kind="history" />} />
        <Stats>
          <Stat label="First response" value={history.averageFirstResponseDays === null ? 'No data' : `${history.averageFirstResponseDays.toFixed(1)} days`} />
          <Stat label="Waiting for information" value={`${Math.round(history.awaitingInformationPercent)}%`} />
          <Stat label="Overdue" value={String(history.overdue)} />
          <Stat label="Override rate" value={history.overrideRate === null ? 'No data' : `${Math.round(history.overrideRate * 100)}%`} />
        </Stats>
      </Panel>
      <Panel>
        <PanelHeader title="This workspace" actions={<SourceTag kind="measured" />} />
        <Stats>
          <Stat label="Median preparation" value={measured ? seconds(live.medianPreparationSeconds!) : 'Not yet'} note={measured ? `${seconds(live.averagePreparationSeconds!)} on average` : undefined} quiet={!measured} />
          <Stat label="Agent runs" value={String(live.runs)} />
          <Stat label="Model calls" value={live.modelCalls.toLocaleString('en-US')} />
          <Stat label="Human decisions" value={String(live.decisions)} />
        </Stats>
      </Panel>
    </div>
  );
}

const seconds = (n: number) => formatDuration(n * 1000);

function Stats({ children }: { children: ReactNode }) {
  return <dl className="grid grid-cols-2 justify-between gap-x-6 gap-y-0.5 px-4 py-3.5 sm:grid-cols-[repeat(4,auto)]">{children}</dl>;
}

/** The rows are shared, so the values stay on one line when a label needs two. */
function Stat({ label, value, note, quiet }: { label: string; value: string; note?: string | undefined; quiet?: boolean }) {
  return (
    <div className="row-span-3 grid grid-rows-subgrid max-sm:pb-2">
      <dt className="self-end text-xs text-muted">{label}</dt>
      <dd className={cn('font-semibold', quiet ? 'text-base text-muted' : 'text-xl')}>{value}</dd>
      <dd className="text-xs text-muted">{note}</dd>
    </div>
  );
}

const RECEIVED = 'var(--color-chart-3)';
const DECIDED = 'var(--color-chart-1)';

function Throughput({ metrics }: { metrics: Metrics }) {
  const rows = metrics.weekly.map((w) => ({ week: formatDate(w.weekStart, 'short').replace(/, \d{4}$/, ''), Received: w.received, Decided: w.decided }));
  return (
    <ChartPanel title="Received and decided each week" description="Generated from the volumes in the client brief" source="history" actions={<span className="mr-3 max-sm:hidden"><Legend items={[{ label: 'Received', color: RECEIVED }, { label: 'Decided', color: DECIDED }]} /></span>} table={{ columns: ['Week of', 'Received', 'Decided'], rows: rows.map((r) => [r.week, r.Received, r.Decided]) }}>
      <div className="h-60" role="img" aria-label="Line chart of weekly submissions received and decided">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            <XAxis dataKey="week" tickLine={false} axisLine={{ stroke: 'var(--color-line-strong)' }} tick={{ fontSize: 11, fill: 'var(--color-muted)' }} minTickGap={24} />
            <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: 'var(--color-muted)' }} allowDecimals={false} domain={[0, 'auto']} />
            <Tooltip content={<ChartTooltip />} cursor={{ stroke: 'var(--color-faint)', strokeWidth: 1 }} />
            <Line type="monotone" dataKey="Received" stroke={RECEIVED} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: 'white', strokeWidth: 2 }} isAnimationActive={false} />
            <Line type="monotone" dataKey="Decided" stroke={DECIDED} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: 'white', strokeWidth: 2 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ChartPanel>
  );
}

function Outcomes({ metrics }: { metrics: Metrics }) {
  const { quote, decline, refer, overridden, total } = metrics.decisions;
  const parts = [{ label: 'Quoted', value: quote, color: 'bg-chart-1' }, { label: 'Referred', value: refer, color: 'bg-chart-3' }, { label: 'Declined', value: decline, color: 'bg-chart-4' }];
  return (
    <ChartPanel title="What people decided" description={`${plural(total, 'decision')} by underwriters`} source="all" table={{ columns: ['Outcome', 'Decisions'], rows: [...parts.map((p) => [p.label, p.value] as [string, number]), ['Overrode the suggestion', overridden]] }}>
      {total === 0 ? <p className="text-sm text-muted">No decisions yet.</p> : (
        <>
          <div className="flex h-6 gap-0.5 overflow-hidden rounded-sm" role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(', ')}>{parts.filter((p) => p.value > 0).map((p) => <span key={p.label} title={`${p.label}: ${p.value}`} className={p.color} style={{ width: `${(p.value / total) * 100}%` }} />)}</div>
          <ul className="mt-3 divide-y divide-line">{parts.map((p) => <li key={p.label} className="flex items-center gap-2 py-2 text-sm"><span aria-hidden className={cn('size-2.5 rounded-xs', p.color)} />{p.label}<span className="num ml-auto font-medium">{p.value}</span><span className="num w-10 text-right text-xs text-muted">{Math.round((p.value / total) * 100)}%</span></li>)}</ul>
          <p className="border-t border-line pt-2.5 text-xs text-ink-2"><span className="font-medium text-ink">{overridden} of {total}</span> departed from the AI suggestion, each with a written explanation. An override rate near zero would suggest rubber-stamping; a high one would suggest poor suggestions.</p>
        </>
      )}
    </ChartPanel>
  );
}

function ImpactCalculator() {
  const [inputs, setInputs] = useState<ImpactInputs>(DEFAULT_INPUTS);
  const r = estimateImpact(inputs);
  const set = (key: keyof ImpactInputs) => (value: number) => setInputs((prev) => ({ ...prev, [key]: value }));
  const hours = (n: number) => Math.round(n).toLocaleString('en-US');
  return (
    <Panel data-testid="impact">
      <PanelHeader title="What faster preparation could be worth" description="A planning estimate from inputs you set. Replace the defaults with timings from a two-week shadow run." actions={<><SourceTag kind="assumption" /><Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => setInputs(DEFAULT_INPUTS)}>Reset</Button></>} />
      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-4 px-4 py-4 lg:border-r lg:border-line">
          <p className="eyebrow">From the client brief</p>
          <div className="grid gap-x-5 gap-y-3.5 sm:grid-cols-2">
            <Slider label="Submissions a month" value={inputs.submissionsPerMonth} onChange={set('submissionsPerMonth')} min={200} max={3000} step={50} />
            <Slider label="Underwriting assistants" value={inputs.assistants} onChange={set('assistants')} min={1} max={30} />
          </div>
          <p className="text-xs text-muted">That is about <span className="num font-medium text-ink-2" data-testid="impact-per-underwriter">{Math.round(r.submissionsPerUnderwriter).toLocaleString('en-US')}</span> submissions a month for each of {inputs.underwriters} underwriters.</p>
          <p className="eyebrow pt-1">Assumptions to replace</p>
          <div className="grid gap-x-5 gap-y-3.5 sm:grid-cols-2">
            <Slider label="Manual preparation" suffix=" min" value={inputs.manualMinutes} onChange={set('manualMinutes')} min={10} max={120} step={5} />
            <Slider label="Preparation with agents" suffix=" min" value={inputs.assistedMinutes} onChange={set('assistedMinutes')} min={5} max={120} step={5} />
            <Slider label="Loaded cost per hour" prefix="$" value={inputs.hourlyCost} onChange={set('hourlyCost')} min={20} max={120} step={1} />
            <Slider label="Submissions using agents" suffix="%" value={inputs.adoption} onChange={set('adoption')} min={0} max={100} step={5} />
          </div>
        </div>
        <div className="flex flex-col justify-between gap-4 px-4 py-4">
          <div>
            <p className="text-sm text-ink-2">Assistant hours released each month</p>
            <p className="text-3xl font-semibold" data-testid="impact-hours">{r.hoursReleased >= 0 ? hours(r.hoursReleased) : `${hours(-r.hoursReleased)} more needed`}</p>
            <p className="mt-0.5 text-sm text-muted">{r.hoursReleased > 0 ? `About ${hours(r.hoursPerAssistant)} hours per assistant, or ${formatMoney(r.monthlyValue)} of time a month at the cost you set.` : 'With these inputs the agents would not save time.'}</p>
          </div>
          <div className="space-y-3">
            <Load label="Preparation workload today" hours={r.hoursNow} load={r.loadNow} color="bg-chart-2" />
            <Load label="With agents" hours={r.hoursWith} load={r.loadWith} color="bg-chart-1" />
            <p className="text-xs text-muted">Capacity is {inputs.assistants} assistants at {HOURS_PER_ASSISTANT} working hours a month. The mark is 100% of that.</p>
          </div>
          <p className="border-t border-line pt-3 text-xs text-ink-2">Released time shortens the {inputs.currentResponseDays}-day first response only if it goes to waiting submissions. This page does not predict response time, hit ratio or loss ratio. {formatCompactMoney(r.monthlyValue)} a month is time value, not cash.</p>
        </div>
      </div>
    </Panel>
  );
}

function Slider({ label, value, onChange, min, max, step = 1, prefix = '', suffix = '' }: { label: ReactNode; value: number; onChange: (n: number) => void; min: number; max: number; step?: number; prefix?: string; suffix?: string }) {
  const id = useId();
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2"><label htmlFor={id} className="text-xs text-ink-2">{label}</label><output htmlFor={id} className="num text-sm font-semibold">{prefix}{value.toLocaleString('en-US')}{suffix}</output></div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1.5 h-4 w-full cursor-pointer accent-teal" />
    </div>
  );
}

function Load({ label, hours, load, color }: { label: string; hours: number; load: number; color: string }) {
  const scale = 1.6;
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs"><span className="text-ink-2">{label}</span><span className="num font-medium">{Math.round(hours).toLocaleString('en-US')} hours, {Math.round(load * 100)}%</span></div>
      <div className="relative mt-1 h-2.5 rounded-r-sm bg-sunken"><span className={cn('absolute inset-y-0 left-0 rounded-r-sm', color)} style={{ width: `${Math.min(100, (load / scale) * 100)}%` }} /><span aria-hidden className="absolute -inset-y-1 w-0.5 rounded-full bg-navy" style={{ left: `${100 / scale}%` }} /></div>
    </div>
  );
}
