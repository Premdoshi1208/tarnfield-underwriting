import { Bot, Building2, Inbox, KeyRound, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { BootstrapResponse, DemoState, PolicyStatusResponse } from '../../../shared/api';
import type { AiStatus } from '../../../shared/domain';
import { formatDuration } from '../../../shared/format';
import { api } from '../../lib/api';
import { usePageTitle } from '../../lib/hooks';
import { keys, queryClient, useAction, usePolicyStatus } from '../../lib/queries';
import { useSession } from '../../lib/session';
import { formatDateTime } from '../../lib/time';
import { Badge, type Tone } from '../../ui/badge';
import { ErrorState, Meter, Skeleton } from '../../ui/feedback';
import { Segmented, Switch } from '../../ui/form';
import { Page, PageHeader, Panel, PanelHeader } from '../../ui/panel';
import { Attempts } from './attempts';
import { Records } from './records';

export function IntegrationsPage() {
  usePageTitle('Integrations');
  const { data, error, refetch } = usePolicyStatus();
  const { data: session, can } = useSession();
  if (error && !data) return <ErrorState className="py-24" message={error.message} onRetry={() => void refetch()} />;
  return (
    <Page>
      <PageHeader title="Integrations" description="Tarnfield sits beside the systems you already run. The agents and models are live. The connections to outside systems are simulated for this demonstration." />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Connections status={data} />
        <div className="space-y-5">
          <Models />
          {can('demo.control') ? <FailureControls demo={session.demo} /> : null}
        </div>
      </div>
      {data ? <><Attempts attempts={data.attempts} /><Records records={data.records} /></> : <><Skeleton className="h-56" /><Skeleton className="h-72" /></>}
    </Page>
  );
}

const AI_STATE: Record<AiStatus['state'], { label: string; tone: Tone; detail: string }> = {
  available: { label: 'Live', tone: 'teal', detail: 'Every preparation runs real model calls on Cloudflare Workers AI.' },
  limited: { label: 'Allowance used', tone: 'amber', detail: 'The daily allowance is used up. Files that were read before are still prepared from their recorded answers. New files go to a person.' },
  outage_simulated: { label: 'Outage simulated', tone: 'red', detail: 'Model calls fail on purpose in this workspace, so preparation hands files to a person.' },
};

function Connections({ status }: { status: PolicyStatusResponse | undefined }) {
  const { data: { ai } } = useSession();
  const state = status?.connection.status;
  const tone: Tone = state === 'offline' ? 'red' : state === 'degraded' ? 'amber' : 'teal';
  const label = state === 'offline' ? 'Not responding' : state === 'degraded' ? 'Unreliable' : 'Responding';
  return (
    <Panel>
      <PanelHeader title="Connected systems" description="What is real here, and what a production rollout would connect" />
      <ul className="divide-y divide-line">
        <Connection icon={Building2} title="Policy administration system" state={<Badge tone={tone} dot>{state ? label : 'Checking'}</Badge>} detail={status ? <>Simulated legacy interface at <span className="ref">{status.connection.endpoint}</span>{status.connection.averageLatencyMs !== null ? `, ${formatDuration(status.connection.averageLatencyMs)} on average` : ''}. Records are looked up automatically and written only after a person approves the payload.</> : 'Checking the connection.'} next="Your system's API or a nightly file, through the same adapter." />
        <Connection icon={Inbox} title="Broker inbox" state={<Badge tone="outline">Simulated</Badge>} detail="Submissions arrive from the examples, uploads and pasted emails in this app. Replies are recorded, never emailed." next="A read-only connection to the shared mailbox." />
        <Connection icon={KeyRound} title="Identity" state={<Badge tone="outline">Simulated</Badge>} detail="Four demo identities. Roles and authority limits are enforced by the server." next="Single sign-on, with roles from your directory." />
        <Connection icon={Bot} title="AI models" state={<Badge tone={AI_STATE[ai.state].tone} dot>{AI_STATE[ai.state].label}</Badge>} detail={AI_STATE[ai.state].detail} next="The same models, or ones hosted in your own account." />
      </ul>
    </Panel>
  );
}

function Connection({ icon: Icon, title, state, detail, next }: { icon: LucideIcon; title: string; state: ReactNode; detail: ReactNode; next: string }) {
  return (
    <li className="flex gap-3 px-4 py-3">
      <Icon size={17} strokeWidth={1.7} className="mt-0.5 shrink-0 text-muted" aria-hidden />
      <div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold">{title}</h3>{state}</div><p className="mt-0.5 text-sm text-ink-2">{detail}</p><p className="mt-1 text-xs text-muted">In production: {next}</p></div>
    </li>
  );
}

function Models() {
  const { data: { ai } } = useSession();
  const { budget } = ai;
  return (
    <Panel>
      <PanelHeader title="Models in use" description="Different models for different jobs. Arithmetic and thresholds are never left to a model." />
      <ul className="divide-y divide-line px-4">{ai.models.map((m) => <li key={m.id} className="flex items-baseline justify-between gap-4 py-2 text-sm"><span>{m.task}</span><span className="ref truncate text-muted" title={m.id}>{m.label}</span></li>)}</ul>
      <div className="space-y-2.5 border-t border-line px-4 py-3">
        <Usage label="This workspace today" used={budget.workspaceUsed} limit={budget.workspaceLimit} />
        <Usage label="Whole demo today" used={budget.globalUsed} limit={budget.globalLimit} />
        <p className="text-xs text-muted">Measured in Cloudflare compute units. The limits keep the demo inside the free daily allowance. Resets {formatDateTime(budget.resetsAt)}. When the limit is reached, earlier results stay available and people keep working by hand.</p>
      </div>
    </Panel>
  );
}

function Usage({ label, used, limit }: { label: string; used: number; limit: number }) {
  return <div><p className="flex justify-between text-xs"><span className="text-ink-2">{label}</span><span className="num text-muted">{Math.round(used).toLocaleString('en-US')} of {limit.toLocaleString('en-US')}</span></p><Meter className="mt-1" value={used} max={limit} label={label} tone={used / limit > 0.85 ? 'amber' : 'teal'} /></div>;
}

function FailureControls({ demo }: { demo: DemoState }) {
  const change = useAction((next: Partial<DemoState>) => api.post<BootstrapResponse>('/api/demo', next), { onSuccess: (b) => { queryClient.setQueryData(keys.bootstrap, b); void queryClient.invalidateQueries({ queryKey: keys.policy }); } });
  return (
    <Panel data-testid="failure-controls">
      <PanelHeader title="Try a failure" description="Only affects this workspace" />
      <div className="space-y-4 px-4 py-3.5">
        <Switch label="AI models unavailable" description="Preparation keeps every value it can read without a model and hands the file to a person." checked={demo.aiOutage} disabled={change.isPending} onCheckedChange={(on) => change.mutate({ aiOutage: on })} data-testid="ai-outage" />
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3.5">
          <div><p className="text-sm font-medium">Policy system</p><p className="text-xs text-muted">Retries reuse the same key, so a record is never created twice.</p></div>
          <Segmented size="sm" label="Policy system failure" value={demo.policyOutage} onChange={(v) => change.mutate({ policyOutage: v })} options={[{ value: 'none', label: 'Working' }, { value: 'next_request', label: 'Fail once' }, { value: 'all', label: 'Down' }]} />
        </div>
      </div>
    </Panel>
  );
}
