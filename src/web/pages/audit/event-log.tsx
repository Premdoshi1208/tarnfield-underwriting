/** The log, newest first, with filters that stay in the address. */
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { AuditEvent, EventCategory } from '../../../shared/domain';
import { PEOPLE } from '../../../shared/people';
import { useAddressField, useAddressParams } from '../../lib/address';
import { useAudit } from '../../lib/queries';
import { dayBounds, formatDateTime, formatDateTimeFull } from '../../lib/time';
import { Button } from '../../ui/button';
import { cn } from '../../ui/cn';
import { EmptyState, ErrorState, Skeleton } from '../../ui/feedback';
import { actorLabel, CATEGORY_META, EventIcon, eventMeta } from '../../ui/events';
import { Input, SearchInput, Select } from '../../ui/form';

const PAGE = 50;
const NO_FILTER = { q: null, category: null, actor: null, submission: null, from: null, to: null };

export function EventLog() {
  const [params, change] = useAddressParams();
  const [offset, setOffset] = useState(0);
  const get = (name: keyof typeof NO_FILTER) => params.get(name) ?? '';
  const set = (changes: Partial<Record<keyof typeof NO_FILTER, string | null>>) => { change(changes); setOffset(0); };
  const text = useAddressField('q', (q) => set({ q }));
  const submission = useAddressField('submission', (id) => set({ submission: id }));
  const from = useAddressField('from', (day) => set({ from: day }));
  const to = useAddressField('to', (day) => set({ to: day }));
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries({ q: get('q'), category: get('category'), actor: get('actor'), submission: get('submission').toUpperCase(), from: dayBounds(get('from'))?.from, to: dayBounds(get('to'))?.to })) if (v) search.set(k, v);
  search.set('limit', String(PAGE));
  search.set('offset', String(offset));
  const { data, error, refetch, isPlaceholderData } = useAudit(search.toString());
  const filtered = Object.keys(NO_FILTER).some((name) => params.has(name));

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
        <SearchInput aria-label="Search events" placeholder="Search the log" {...text} className="w-full sm:w-56" />
        <Select aria-label="Category" value={get('category')} onChange={(e) => set({ category: e.target.value })}><option value="">All activity</option>{(Object.keys(CATEGORY_META) as EventCategory[]).map((c) => <option key={c} value={c}>{CATEGORY_META[c].label}</option>)}</Select>
        <Select aria-label="Person" value={get('actor')} onChange={(e) => set({ actor: e.target.value })}><option value="">Anyone</option>{PEOPLE.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
        <Input aria-label="Submission reference" placeholder="SUB-10479" {...submission} className="w-28 uppercase" />
        <span className="flex items-center gap-2">
          <label htmlFor="audit-from" className="text-xs text-muted">From</label><Input id="audit-from" type="date" {...from} className="w-32 sm:w-34" />
          <label htmlFor="audit-to" className="text-xs text-muted">to</label><Input id="audit-to" type="date" {...to} className="w-32 sm:w-34" />
        </span>
        {filtered ? <Button size="sm" variant="ghost" onClick={() => set(NO_FILTER)}>Clear</Button> : null}
      </div>
      {error && !data ? <ErrorState message={error.message} onRetry={() => void refetch()} />
        : !data ? <div className="space-y-2 p-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-10" />)}</div>
        : data.events.length === 0 ? <EmptyState title="No event matches">Widen the dates or clear a filter.</EmptyState>
        : <ul className={cn('divide-y divide-line', isPlaceholderData && 'opacity-60')}>{data.events.map((e) => <EventRow key={e.id} event={e} />)}</ul>}
      {data && data.total > 0 ? (
        <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-2.5 text-xs text-muted">
          <span className="num">{offset + 1} to {Math.min(offset + PAGE, data.total)} of {data.total.toLocaleString('en-US')}</span>
          <span className="flex gap-1.5"><Button size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>Newer</Button><Button size="sm" disabled={offset + PAGE >= data.total} onClick={() => setOffset(offset + PAGE)}>Older</Button></span>
        </div>
      ) : null}
    </>
  );
}

function EventRow({ event }: { event: AuditEvent }) {
  const [open, setOpen] = useState(false);
  return (
    <li data-testid="audit-event">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="grid w-full grid-cols-[24px_minmax(0,1fr)_14px] items-start gap-3 px-4 py-2.5 text-left outline-offset-[-2px] transition-colors hover:bg-raised md:grid-cols-[24px_minmax(0,1fr)_232px_120px_14px] md:items-center">
        <EventIcon category={event.category} type={event.type} />
        <span className="min-w-0"><span className="block text-sm">{event.summary}</span><span className="block text-xs text-muted md:truncate">{event.submissionId ? <><span className="ref">{event.submissionId}</span>{event.insured ? ` · ${event.insured}` : ''}</> : eventMeta(event).label}<span className="md:hidden">, {actorLabel(event)}, {formatDateTime(event.at)}</span></span></span>
        <span className="truncate text-xs text-ink-2 max-md:hidden">{actorLabel(event)}</span>
        <span className="num text-right text-xs text-muted max-md:hidden">{formatDateTime(event.at)}</span>
        <ChevronDown size={14} aria-hidden className={cn('text-faint transition-transform', open && 'rotate-180')} />
      </button>
      {open ? (
        <div className="animate-rise border-t border-line bg-raised px-4 py-3 md:pl-13">
          <dl className="grid gap-x-6 gap-y-1.5 text-xs sm:grid-cols-[112px_minmax(0,1fr)] [&_dt]:text-muted">
            <dt>Event</dt><dd><span className="ref">{event.type}</span>, number {event.seq}{event.origin === 'seed' ? ', part of the synthetic history' : ''}</dd>
            <dt>Recorded</dt><dd>{formatDateTimeFull(event.at)}</dd>
            <dt>Hash</dt><dd className="ref break-all">{event.hash}</dd>
            <dt>Previous hash</dt><dd className="ref break-all">{event.prevHash}</dd>
            {Object.keys(event.data).length ? <><dt>Details</dt><dd><pre className="scroll-slim max-h-64 overflow-auto rounded-md border border-line bg-surface p-2.5 font-mono text-2xs whitespace-pre-wrap">{JSON.stringify(event.data, null, 2)}</pre></dd></> : null}
          </dl>
          {event.submissionId ? <Link to={`/submissions/${event.submissionId}?tab=activity`} className="mt-2.5 inline-block text-xs font-medium text-teal hover:underline">Open {event.submissionId}</Link> : null}
        </div>
      ) : null}
    </li>
  );
}
