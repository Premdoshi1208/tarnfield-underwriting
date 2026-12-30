/** Everything that was sent to the policy system, with the exact request and answer. */
import { RotateCw } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { PolicySyncResponse } from '../../../shared/api';
import type { PolicySyncAttempt } from '../../../shared/domain';
import { formatDuration } from '../../../shared/format';
import { api } from '../../lib/api';
import { useAction } from '../../lib/queries';
import { useSession } from '../../lib/session';
import { formatDateTime } from '../../lib/time';
import { Badge, type Tone } from '../../ui/badge';
import { Button } from '../../ui/button';
import { EmptyState } from '../../ui/feedback';
import { Dialog } from '../../ui/overlay';
import { Panel, PanelHeader } from '../../ui/panel';
import { Table, TableCaption, TableWrap, Td, Th, Tr } from '../../ui/table';
import { Payload } from '../submission/policy-panel';

const OUTCOME: Record<PolicySyncAttempt['outcome'], { label: string; tone: Tone }> = { success: { label: 'Accepted', tone: 'teal' }, duplicate: { label: 'Already existed', tone: 'neutral' }, failure: { label: 'Failed', tone: 'red' } };

export function Attempts({ attempts }: { attempts: PolicySyncAttempt[] }) {
  const { can } = useSession();
  const [open, setOpen] = useState<PolicySyncAttempt | null>(null);
  const retry = useAction((id: string) => api.post<PolicySyncResponse>(`/api/policy/retry/${id}`), { success: (r) => (r.attempt.outcome === 'failure' ? 'The policy system is still not accepting records.' : `Record ${r.state.externalId} is in the policy system.`) });
  const rows = [...attempts].sort((a, b) => b.at.localeCompare(a.at));
  const latest = new Map<string, string>();
  for (const a of rows) if (!latest.has(a.submissionId)) latest.set(a.submissionId, a.id);

  const actions = (a: PolicySyncAttempt) => (
    <span className="inline-flex shrink-0 gap-1.5">
      <Button size="sm" variant="ghost" onClick={() => setOpen(a)}>Payload</Button>
      {a.outcome === 'failure' && latest.get(a.submissionId) === a.id && can('policy.sync') ? <Button size="sm" icon={RotateCw} loading={retry.isPending && retry.variables === a.submissionId} onClick={() => retry.mutate(a.submissionId)}>Retry</Button> : null}
    </span>
  );

  return (
    <Panel>
      <PanelHeader title="Records sent to the policy system" description="Every attempt, with the exact request and response" />
      {rows.length === 0 ? <EmptyState title="Nothing has been sent yet">After a decision, open the submission and approve the record. Each attempt is listed here.</EmptyState> : (
        <>
          <TableWrap className="hidden md:block">
            <Table>
              <TableCaption>Policy system attempts</TableCaption>
              <thead><tr><Th>Submission</Th><Th>When</Th><Th>Result</Th><Th>Message</Th><Th align="right">Time</Th><Th><span className="sr-only">Actions</span></Th></tr></thead>
              <tbody>
                {rows.map((a) => (
                  <Tr key={a.id} data-testid="sync-attempt">
                    <Td className="max-w-60"><Insured attempt={a} /><span className="ref text-muted">{a.submissionId}</span></Td>
                    <Td className="num whitespace-nowrap text-ink-2">{formatDateTime(a.at)}{a.attempt > 1 ? <span className="block text-xs text-muted">Attempt {a.attempt}</span> : null}</Td>
                    <Td><Result attempt={a} /></Td>
                    <Td className="max-w-80 text-ink-2">{a.message}</Td>
                    <Td align="right" className="whitespace-nowrap">{formatDuration(a.latencyMs)}</Td>
                    <Td align="right">{actions(a)}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </TableWrap>
          <ul className="divide-y divide-line text-sm md:hidden">
            {rows.map((a) => (
              <li key={a.id} className="px-4 py-3">
                <div className="flex items-start justify-between gap-3"><Insured attempt={a} /><Result attempt={a} /></div>
                <p className="num text-xs text-muted"><span className="ref">{a.submissionId}</span> · {formatDateTime(a.at)}{a.attempt > 1 ? `, attempt ${a.attempt}` : ''}</p>
                <div className="mt-1 flex items-center justify-between gap-3"><p className="min-w-0 text-ink-2">{a.message}</p>{actions(a)}</div>
              </li>
            ))}
          </ul>
        </>
      )}
      {open ? (
        <Dialog open onOpenChange={(o) => { if (!o) setOpen(null); }} size="lg" title={`${open.insured}, attempt ${open.attempt}`} description={`${formatDateTime(open.at)}. The system answered ${open.httpStatus || 'nothing before the timeout'}.`}>
          <h3 className="mb-1 text-sm font-semibold">Request</h3>
          <Payload payload={open.request} idempotencyKey={open.idempotencyKey} />
          <h3 className="mt-5 mb-1 text-sm font-semibold">Response</h3>
          <pre className="scroll-slim max-h-56 overflow-auto rounded-md border border-line bg-raised p-3 font-mono text-xs">{JSON.stringify(open.response, null, 2)}</pre>
        </Dialog>
      ) : null}
    </Panel>
  );
}

const Insured = ({ attempt: { submissionId, insured } }: { attempt: PolicySyncAttempt }) => <Link to={`/submissions/${submissionId}?tab=decision`} className="block min-w-0 truncate rounded-xs font-medium hover:text-teal">{insured}</Link>;

const Result = ({ attempt: { outcome, httpStatus } }: { attempt: PolicySyncAttempt }) => <Badge tone={OUTCOME[outcome].tone}>{OUTCOME[outcome].label}, {httpStatus || 'timeout'}</Badge>;
