import { ChevronDown, Download, ShieldCheck, ShieldX } from 'lucide-react';
import { useSearchParams } from 'react-router';
import type { AuditVerifyResponse } from '../../../shared/api';
import { plural } from '../../../shared/format';
import { api } from '../../lib/api';
import { usePageTitle } from '../../lib/hooks';
import { useAction, useAudit } from '../../lib/queries';
import { formatDateTimeFull } from '../../lib/time';
import { Button } from '../../ui/button';
import { cn } from '../../ui/cn';
import { Menu, MenuItem } from '../../ui/overlay';
import { Page, PageHeader, Panel } from '../../ui/panel';
import { TabPanel, Tabs } from '../../ui/tabs';
import { DecisionList } from './decision-list';
import { EventLog } from './event-log';
import { save } from './save';

export function AuditPage() {
  usePageTitle('Audit and compliance');
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'decisions' ? 'decisions' : 'events';
  return (
    <Page>
      <PageHeader
        title="Audit and compliance"
        description="Who did what, when, on which evidence. Events can be added but not changed, and each one is linked to the one before it."
        actions={
          <Menu trigger={<Button icon={Download} iconRight={ChevronDown}>Export</Button>}>
            <MenuItem onSelect={() => save('/api/audit/events.csv', 'tarnfield-audit-events.csv')}>Audit events (CSV)</MenuItem>
            <MenuItem onSelect={() => save('/api/decisions.csv', 'tarnfield-decisions.csv')}>Decisions (CSV)</MenuItem>
            <MenuItem onSelect={() => save('/api/submissions.csv', 'tarnfield-submissions.csv')}>Submissions (CSV)</MenuItem>
          </Menu>
        }
      />
      <Integrity />
      <Panel>
        <Tabs label="Records" value={tab} onValueChange={(t) => setParams(t === 'events' ? {} : { tab: t })} items={[{ value: 'events', label: 'Event log' }, { value: 'decisions', label: 'Decisions' }]}>
          <TabPanel value="events"><EventLog /></TabPanel>
          <TabPanel value="decisions"><DecisionList /></TabPanel>
        </Tabs>
      </Panel>
    </Page>
  );
}

function Integrity() {
  const { data } = useAudit('limit=1');
  const verify = useAction(() => api.get<AuditVerifyResponse>('/api/audit/verify'));
  const result = verify.data;
  const Icon = result && !result.ok ? ShieldX : ShieldCheck;
  return (
    <Panel className="flex items-center gap-x-5 gap-y-3 px-4 py-3.5 max-sm:flex-wrap" data-testid="integrity">
      <Icon size={24} strokeWidth={1.6} aria-hidden className={cn('shrink-0', result ? (result.ok ? 'text-teal' : 'text-red') : 'text-muted')} />
      <div className="min-w-0 flex-1 max-sm:order-first max-sm:basis-full">
        <div role="status">
          <p className="text-base font-semibold">{!result ? 'Check that the log is intact' : result.ok ? 'The log is intact' : 'The log is not intact'}</p>
          {result ? <p className={cn('mt-0.5 max-w-[84ch] text-sm', !result.ok && 'text-red')}>{finding(result)}</p> : null}
        </div>
        <p className="mt-1 max-w-[104ch] text-xs text-muted">
          {result ? <>Checked {formatDateTimeFull(result.verifiedAt)}. Latest fingerprint <span className="ref">{result.headHash.slice(0, 24)}</span>. </> : null}
          Each event stores a SHA-256 hash of its content and of the previous event, so editing or removing one breaks every later link. Decisions, corrections, analyses and guide versions are compared with the hash in their event. This makes tampering evident inside the application. It is not a certified archive: a production deployment would also write to external, retention-locked storage.
        </p>
      </div>
      {data && !result ? <span className="num text-xs whitespace-nowrap text-muted">{plural(data.chain.length, 'event')}</span> : null}
      <Button className="max-sm:ml-auto" loading={verify.isPending} onClick={() => verify.mutate(undefined)} data-testid="verify-chain">{result ? 'Check again' : 'Verify log'}</Button>
    </Panel>
  );
}

function finding({ ok, eventsChecked, recordsChecked, brokenAtSeq, recordProblem }: AuditVerifyResponse): string {
  if (ok) return `${plural(eventsChecked, 'event')}${recordsChecked > 0 ? ` and ${plural(recordsChecked, 'stored record')}` : ''} checked. Nothing was changed or removed.`;
  const broken = brokenAtSeq === null ? null : `The chain breaks at event ${brokenAtSeq}: it was changed, or the one before it was removed.`;
  return [broken, recordProblem, 'Export the events and find out what happened before anyone relies on the record.'].filter(Boolean).join(' ');
}
