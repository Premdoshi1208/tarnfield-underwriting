import { ArrowRightLeft, ChevronDown, CircleCheck, RotateCw } from 'lucide-react';
import { useState } from 'react';
import type { PolicySyncResponse } from '../../../shared/api';
import type { SubmissionDetail } from '../../../shared/domain';
import { api, errorMessage } from '../../lib/api';
import { keys, queryClient, useAction, usePolicyPreview } from '../../lib/queries';
import { useSession } from '../../lib/session';
import { formatDateTime } from '../../lib/time';
import { Badge } from '../../ui/badge';
import { Button } from '../../ui/button';
import { cn } from '../../ui/cn';
import { Callout } from '../../ui/feedback';
import { Dialog } from '../../ui/overlay';
import { PolicyRecords, recordsFound } from './policy-records';

const STATE = {
  not_synced: { label: 'Not in the policy system', tone: 'outline' },
  synced: { label: 'In the policy system', tone: 'teal' },
  failed: { label: 'Last attempt failed', tone: 'red' },
  out_of_date: { label: 'Changed since last sync', tone: 'amber' },
} as const;

/** Creates the legacy record only after a person has read the exact payload and approved it. */
export function PolicyPanel({ detail }: { detail: SubmissionDetail }) {
  const { can } = useSession();
  const { id, insured } = detail.summary;
  const { data, isError, refetch } = usePolicyPreview(id, detail.analysis !== null);
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const state = detail.policySync;
  const sync = useAction((key: string) => api.post<PolicySyncResponse>(`/api/submissions/${id}/policy/sync`, { submissionVersion: detail.summary.version, confirmed: true }, key), {
    onSuccess: (res) => {
      queryClient.setQueryData(keys.submission(id), res.detail);
      void queryClient.invalidateQueries({ queryKey: keys.policyPreview(id) });
      if (res.attempt.outcome === 'failure') setFailure(res.attempt.message);
      else { setOpen(false); setFailure(null); }
    },
    success: ({ attempt, state: now }) => {
      if (attempt.outcome === 'failure') return 'The policy system did not accept the record.';
      const repeated = attempt.attempt > state.attempts + 1;
      return `Record ${now.externalId} is in the policy system.${repeated ? ' The first request failed and was repeated with the same key.' : ''}`;
    },
    onError: (e) => setFailure(errorMessage(e)),
  });
  if (!detail.analysis) return null;
  const meta = STATE[state.status];
  return (
    <section aria-label="Policy administration system" data-testid="policy-panel" className="rounded-lg border border-line bg-surface shadow-card">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
        <ArrowRightLeft size={16} strokeWidth={1.8} className="shrink-0 text-muted" aria-hidden />
        <div className="min-w-0 flex-1 basis-56">
          <h2 className="text-sm font-semibold">Policy administration system <span className="font-normal text-muted">(simulated)</span></h2>
          <p className="text-xs text-muted">
            {state.externalId ? <>Record <span className="ref text-ink-2">{state.externalId}</span>{state.lastAttemptAt ? `, ${formatDateTime(state.lastAttemptAt)}` : ''}. </> : null}
            {data ? recordsFound(insured, data.matches) : isError ? <>Existing records could not be looked up. <button type="button" onClick={() => void refetch()} className="rounded-xs font-medium text-teal hover:underline">Try again</button></> : 'Looking for existing records.'}
          </p>
        </div>
        <Badge tone={meta.tone}>{meta.label}</Badge>
        {can('policy.sync') && state.status !== 'synced' ? <Button size="sm" className="ml-auto" disabled={!data} icon={state.status === 'failed' ? RotateCw : undefined} onClick={() => { setFailure(null); setOpen(true); }} data-testid="open-sync">{state.status === 'failed' ? 'Try again' : state.status === 'out_of_date' ? 'Update record' : 'Create record'}</Button> : null}
      </div>
      <PolicyRecords insured={insured} records={data?.matches ?? []} />
      <Dialog
        open={open}
        onOpenChange={setOpen}
        size="lg"
        title="Send this record to the policy system"
        description="These are the exact fields the legacy system will receive. Nothing is sent until you approve."
        footer={<><Button onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" disabled={!data} loading={sync.isPending} onClick={() => { if (data) sync.mutate(data.idempotencyKey); }} data-testid="confirm-sync">Approve and send</Button></>}
      >
        {failure ? <Callout tone="danger" role="alert" title="The record was not created" className="mb-4">{failure} Sending again is safe: the same key prevents a second record.</Callout> : null}
        {data ? <Payload payload={data.payload} idempotencyKey={data.idempotencyKey} /> : null}
      </Dialog>
    </section>
  );
}

export function Payload({ payload, idempotencyKey }: { payload: Record<string, unknown>; idempotencyKey?: string }) {
  const [raw, setRaw] = useState(false);
  return (
    <div>
      <table className="w-full text-sm">
        <caption className="sr-only">Payload fields</caption>
        <tbody>{Object.entries(payload).map(([k, v]) => <tr key={k} className="border-b border-line last:border-b-0"><th scope="row" className="ref w-44 py-1.5 pr-4 text-left align-top font-normal text-muted">{k}</th><td className="num py-1.5 break-words">{typeof v === 'object' && v !== null ? <span className="ref">{JSON.stringify(v)}</span> : String(v ?? '')}</td></tr>)}</tbody>
      </table>
      {idempotencyKey ? <p className="mt-3 flex items-center gap-1.5 text-xs text-muted"><CircleCheck size={13} className="text-teal" aria-hidden />Idempotency key <span className="ref">{idempotencyKey}</span></p> : null}
      <button type="button" aria-expanded={raw} onClick={() => setRaw((r) => !r)} className="mt-2 inline-flex items-center gap-1 rounded-xs text-xs font-medium text-teal"><ChevronDown size={12} aria-hidden className={cn('transition-transform', !raw && '-rotate-90')} />Raw JSON</button>
      {raw ? <pre className="scroll-slim mt-2 max-h-72 overflow-auto rounded-md border border-line bg-raised p-3 font-mono text-xs">{JSON.stringify(payload, null, 2)}</pre> : null}
    </div>
  );
}
