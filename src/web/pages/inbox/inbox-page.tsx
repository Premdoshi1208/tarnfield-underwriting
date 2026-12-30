import { Bookmark, BookmarkPlus, Download, FilterX, Inbox as InboxIcon, Play, UserRoundPlus, X } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import type { BulkRequest, SubmissionsResponse } from '../../../shared/api';
import { formatCompactMoney, plural } from '../../../shared/format';
import { PEOPLE } from '../../../shared/people';
import { useAddressField, useAddressParams } from '../../lib/address';
import { api, download, errorMessage } from '../../lib/api';
import { useNow, usePageTitle, useStoredState } from '../../lib/hooks';
import { filterSubmissions, INBOX_VIEWS, sortSubmissions, type InboxView, type SortKey } from '../../lib/inbox';
import { keys, queryClient, useAction, useSubmissions } from '../../lib/queries';
import { useSession } from '../../lib/session';
import { useOpenIntake } from '../../shell/intake-context';
import { Button, IconButton } from '../../ui/button';
import { cn } from '../../ui/cn';
import { Avatar } from '../../ui/domain';
import { EmptyState, ErrorState, Skeleton } from '../../ui/feedback';
import { Checkbox, Field, Input, SearchInput, Select } from '../../ui/form';
import { Menu, MenuItem, MenuLabel, Popover } from '../../ui/overlay';
import { Page, PageHeader, Panel } from '../../ui/panel';
import { Table, TableCaption, TableWrap, Th } from '../../ui/table';
import { InboxCard, InboxRow } from './inbox-row';

interface SavedView { name: string; query: string }

export function InboxPage() {
  usePageTitle('Submission inbox');
  const { data, error, refetch } = useSubmissions();
  const { can } = useSession();
  const openIntake = useOpenIntake();
  const now = useNow();
  const navigate = useNavigate();
  const [params, change] = useAddressParams();
  const [saved, setSaved] = useStoredState<SavedView[]>('inbox-views', []);
  const [marked, setMarked] = useState<string[]>([]);

  const set = (changes: Record<string, string | null>, keepIds = false) => {
    const keepLabel = keepIds || 'issue' in changes || 'owner' in changes;
    change({ ...(keepIds ? {} : { ids: null }), ...(keepLabel ? {} : { label: null }), ...changes });
    setMarked([]);
  };
  const show = (query: string) => { void navigate({ search: query }); setMarked([]); };
  const search = useAddressField('q', (q) => set({ q }));

  const ids = params.get('ids')?.split(',').filter(Boolean) ?? null;
  const filter = {
    view: (INBOX_VIEWS.some((v) => v.id === params.get('view')) ? params.get('view') : 'open') as InboxView,
    broker: params.get('broker') ?? '', owner: params.get('owner') ?? '', issue: params.get('issue') ?? '', ids,
  };
  const sort = (params.get('sort') ?? 'priority') as SortKey;
  const dir = params.get('dir') === 'desc' ? 'desc' : 'asc';
  const query = useDeferredValue(search.value);

  const all = useMemo(() => data?.submissions ?? [], [data]);
  const rows = useMemo(() => sortSubmissions(filterSubmissions(all, { ...filter, q: query }, now), sort, dir, now), [all, params, query, now]); // eslint-disable-line react-hooks/exhaustive-deps
  const brokers = useMemo(() => [...new Set(all.map((s) => s.broker.company))].sort(), [all]);
  const narrowed = Boolean(query || filter.broker || filter.owner || filter.issue || ids);
  const total = rows.reduce((n, s) => n + (s.tiv ?? 0), 0);

  if (error && !data) return <ErrorState className="py-24" message={error.message} onRetry={() => void refetch()} />;
  const onSort = (key: SortKey) => () => set({ sort: key, dir: sort === key && dir === 'asc' ? 'desc' : 'asc' }, true);
  const sortOf = (key: SortKey) => (sort === key ? dir : null);
  // Saved views, links and live updates change the rows. A mark on a row that is no longer listed must not count.
  const selected = rows.filter((s) => marked.includes(s.id)).map((s) => s.id);
  const allSelected = rows.length > 0 && selected.length === rows.length;

  return (
    <Page wide>
      <PageHeader
        title="Submission inbox"
        description={data ? `${plural(rows.length, 'submission')}${total > 0 ? `, ${formatCompactMoney(total)} insured value` : ''}` : 'Loading submissions'}
        actions={<>
          <Button icon={Download} onClick={() => void download('/api/submissions.csv', 'tarnfield-submissions.csv').then(() => toast.success('Submissions exported.')).catch((e: unknown) => toast.error(errorMessage(e)))}>Export CSV</Button>
          {can('submission.create') ? <Button icon={InboxIcon} onClick={openIntake}>Receive submission</Button> : null}
        </>}
      />

      <div className="space-y-3">
        <div role="tablist" aria-label="Inbox views" className="scroll-slim -mx-1 flex gap-1 overflow-x-auto px-1 pb-0.5">
          {INBOX_VIEWS.map((v) => {
            const count = all.filter((s) => v.match(s, now)).length;
            const active = !ids && v.id === filter.view;
            return (
              <button key={v.id} type="button" role="tab" aria-selected={active} data-testid={`view-${v.id}`} onClick={() => set({ view: v.id })} className={cn('inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium transition-colors', active ? 'bg-navy text-white' : 'text-ink-2 hover:bg-sunken')}>
                {v.label}<span className={cn('num text-xs', active ? 'text-navy-text' : 'text-muted')}>{count}</span>
              </button>
            );
          })}
          {saved.map((v) => (
            <span key={v.name} className="inline-flex shrink-0 items-center rounded-md border border-line bg-surface">
              <button type="button" onClick={() => show(v.query)} className="inline-flex h-7.5 items-center gap-1.5 pl-2.5 text-sm text-ink-2 hover:text-ink"><Bookmark size={13} aria-hidden />{v.name}</button>
              <IconButton icon={X} size="sm" label={`Delete saved view ${v.name}`} onClick={() => setSaved(saved.filter((s) => s.name !== v.name))} />
            </span>
          ))}
        </div>

        <Panel>
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
            <SearchInput aria-label="Search submissions" placeholder="Insured, broker, email or reference" {...search} className="w-full sm:w-72" />
            <Select aria-label="Broker" value={filter.broker} onChange={(e) => set({ broker: e.target.value })} className="max-w-52"><option value="">All brokers</option>{brokers.map((b) => <option key={b}>{b}</option>)}</Select>
            <Select aria-label="Owner" value={filter.owner} onChange={(e) => set({ owner: e.target.value, label: null })}>
              <option value="">Anyone</option>
              <optgroup label="Assistants">{PEOPLE.filter((p) => p.role === 'assistant').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>
              <optgroup label="Underwriters">{PEOPLE.filter((p) => p.role === 'underwriter' || p.role === 'senior_underwriter').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>
            </Select>
            {filter.issue || ids ? <span className="inline-flex h-8 items-center gap-1 rounded-md border border-teal-line bg-teal-tint pr-1 pl-2.5 text-sm text-ink">{params.get('label') ?? 'Filtered'}<IconButton icon={X} size="sm" label="Remove filter" onClick={() => set({ issue: null, ids: null, label: null })} /></span> : null}
            {narrowed ? <Button size="sm" variant="ghost" icon={FilterX} onClick={() => show(filter.view === 'open' ? '' : `view=${filter.view}`)}>Clear</Button> : null}
            <span className="ml-auto flex items-center gap-2">
              {sort !== 'priority' ? <Button size="sm" variant="ghost" onClick={() => set({ sort: null, dir: null }, true)}>Sort by priority</Button> : null}
              <SaveView onSave={(name) => { setSaved([...saved.filter((s) => s.name !== name), { name, query: params.toString() }]); toast.success(`Saved view "${name}".`); }} />
            </span>
          </div>

          {selected.length > 0 ? <BulkBar ids={selected} onDone={() => setMarked([])} /> : null}

          {!data ? <div className="space-y-2 p-4">{Array.from({ length: 9 }, (_, i) => <Skeleton key={i} className="h-10" />)}</div>
            : rows.length === 0 ? (
              <EmptyState icon={InboxIcon} title={narrowed ? 'No submission matches these filters' : 'Nothing here right now'} action={narrowed ? <Button onClick={() => show('')}>Show all open</Button> : can('submission.create') ? <Button variant="primary" onClick={openIntake}>Receive a submission</Button> : null}>
                {narrowed ? 'Try a shorter search or another view.' : 'New broker emails appear here as they arrive.'}
              </EmptyState>
            ) : (
              <>
                <TableWrap className="hidden md:block">
                  <Table data-testid="inbox-table">
                    <TableCaption>Submissions, {rows.length} shown</TableCaption>
                    <thead>
                      <tr>
                        <Th className="w-9 pr-0"><Checkbox aria-label="Select all shown" checked={allSelected ? true : selected.length ? 'indeterminate' : false} onCheckedChange={(on) => setMarked(on === true ? rows.map((s) => s.id) : [])} /></Th>
                        <Th sort={sortOf('insured')} onSort={onSort('insured')} className="w-full">Insured and email</Th>
                        <Th align="right" sort={sortOf('received')} onSort={onSort('received')}>Received</Th>
                        <Th sort={sortOf('status')} onSort={onSort('status')} className="pr-0">Status</Th>
                        <Th sort={sortOf('issues')} onSort={onSort('issues')} className="pl-2">Issues</Th>
                        <Th align="right" sort={sortOf('tiv')} onSort={onSort('tiv')} className="pl-0">Insured value</Th>
                        <Th sort={sortOf('effective')} onSort={onSort('effective')} className="max-xl:hidden">Effective</Th>
                        <Th>AI suggestion</Th>
                        <Th className="max-xl:hidden">Owner</Th>
                        <Th align="right" sort={sortOf('due')} onSort={onSort('due')} className="pl-0">Response</Th>
                      </tr>
                    </thead>
                    <tbody>{rows.map((s) => <InboxRow key={s.id} s={s} now={now} selected={selected.includes(s.id)} onSelect={(on) => setMarked((prev) => (on ? [...prev, s.id] : prev.filter((x) => x !== s.id)))} />)}</tbody>
                  </Table>
                </TableWrap>
                <ul className="divide-y divide-line md:hidden">{rows.map((s) => <InboxCard key={s.id} s={s} now={now} />)}</ul>
              </>
            )}
        </Panel>
      </div>
    </Page>
  );
}

function SaveView({ onSave }: { onSave: (name: string) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  return (
    <Popover open={open} onOpenChange={setOpen} align="end" trigger={<Button size="sm" variant="ghost" icon={BookmarkPlus}>Save view</Button>}>
      <form onSubmit={(e) => { e.preventDefault(); const n = name.trim(); if (!n) return; onSave(n); setName(''); setOpen(false); }}>
        <Field label="Name this view" hint="Keeps the filters and sort order in this browser.">{(p) => <Input {...p} autoFocus maxLength={32} value={name} onChange={(e) => setName(e.target.value)} placeholder="Midwest manufacturers" />}</Field>
        <div className="mt-3 flex justify-end"><Button type="submit" variant="primary" size="sm" disabled={!name.trim()}>Save</Button></div>
      </form>
    </Popover>
  );
}

function BulkBar({ ids, onDone }: { ids: string[]; onDone: () => void }) {
  const { can } = useSession();
  const bulk = useAction((action: BulkRequest['action']) => api.post<SubmissionsResponse>('/api/submissions/bulk', { ids, action }), {
    success: () => `${plural(ids.length, 'submission')} updated.`,
    onSuccess: (next) => { queryClient.setQueryData(keys.submissions, next); onDone(); },
  });
  const assign = (field: 'assistantId' | 'underwriterId', label: string, options: typeof PEOPLE) => (
    <Menu align="start" className="scroll-slim max-h-80 overflow-y-auto" trigger={<Button size="sm" icon={UserRoundPlus}>{label}</Button>}>
      <MenuLabel>{label}</MenuLabel>
      {options.map((p) => <MenuItem key={p.id} onSelect={() => bulk.mutate({ type: 'assign', [field]: p.id })}><Avatar person={p} size={20} />{p.name}</MenuItem>)}
    </Menu>
  );
  return (
    <div role="region" aria-label="Bulk actions" className="flex flex-wrap items-center gap-2 border-b border-teal-line bg-teal-tint px-3 py-2 max-md:hidden">
      <span className="text-sm font-medium">{ids.length} selected</span>
      {can('submission.assign') ? <>{assign('assistantId', 'Assign assistant', PEOPLE.filter((p) => p.role === 'assistant'))}{assign('underwriterId', 'Assign underwriter', PEOPLE.filter((p) => p.role === 'underwriter' || p.role === 'senior_underwriter'))}</> : null}
      {can('submission.analyze') ? <Button size="sm" icon={Play} loading={bulk.isPending} disabled={ids.length > 5} title={ids.length > 5 ? 'Prepare up to five at a time to stay inside the daily model allowance.' : undefined} onClick={() => bulk.mutate({ type: 'analyze' })}>Prepare</Button> : null}
      {!can('submission.assign') ? <span className="text-xs text-muted">Your role is read-only.</span> : null}
      <Button size="sm" variant="ghost" onClick={onDone} className="ml-auto">Clear selection</Button>
    </div>
  );
}
