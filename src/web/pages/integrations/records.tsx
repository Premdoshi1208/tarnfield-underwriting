/** What the policy system already holds. The remark on a record often says why an earlier request went nowhere, so it is always in view. */
import { Search } from 'lucide-react';
import { useState } from 'react';
import type { PolicyRecord } from '../../../shared/domain';
import { formatDate, formatMoney } from '../../../shared/format';
import { api } from '../../lib/api';
import { useAction } from '../../lib/queries';
import { Badge } from '../../ui/badge';
import { Button } from '../../ui/button';
import { EmptyState } from '../../ui/feedback';
import { SearchInput } from '../../ui/form';
import { Panel, PanelHeader } from '../../ui/panel';
import { Table, TableCaption, TableWrap, Td, Th } from '../../ui/table';

/** The list scrolls on its own, so the keyboard has to be able to get into it. */
const SCROLL_AREA = { role: 'region', 'aria-label': 'Policy system records', tabIndex: 0 };

export function Records({ records }: { records: PolicyRecord[] }) {
  const [q, setQ] = useState('');
  const lookup = useAction((name: string) => api.get<{ records: PolicyRecord[] }>(`/api/policy/lookup?q=${encodeURIComponent(name)}`));
  const shown = lookup.data && q ? lookup.data.records : records;
  return (
    <Panel>
      <PanelHeader
        title="Records in the policy system"
        description={lookup.data && q ? `${shown.length} found for "${lookup.variables}"` : `${records.length} fictional records, including any you create`}
        className="max-sm:flex-wrap max-sm:[&>div:last-child]:w-full"
        actions={
          <form onSubmit={(e) => { e.preventDefault(); if (q.trim().length > 1) lookup.mutate(q.trim()); }} className="flex gap-1.5 max-sm:w-full"><SearchInput aria-label="Look up an insured" placeholder="Insured name" value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value) lookup.reset(); }} className="w-52 max-sm:flex-1" /><Button type="submit" icon={Search} loading={lookup.isPending}>Look up</Button></form>
        }
      />
      {shown.length === 0 ? <EmptyState title="No matching record">The policy system has no client, policy or submission under that name.</EmptyState> : (
        <>
          <TableWrap {...SCROLL_AREA} className="hidden max-h-[520px] overflow-y-auto xl:block">
            <Table>
              <TableCaption>Policy system records</TableCaption>
              <thead className="sticky top-0 z-10"><tr><Th>Record</Th><Th className="w-full">Insured</Th><Th>Status</Th><Th>Term and lines</Th><Th align="right">Premium</Th><Th>Source</Th></tr></thead>
              {shown.map((record) => <RecordRows key={record.recordId} record={record} />)}
            </Table>
          </TableWrap>
          <TableWrap {...SCROLL_AREA} className="md:max-h-[520px] md:overflow-y-auto xl:hidden">
            <ul className="divide-y divide-line">{shown.map((record) => <RecordCard key={record.recordId} record={record} />)}</ul>
          </TableWrap>
        </>
      )}
    </Panel>
  );
}

const term = ({ effectiveDate, expirationDate }: PolicyRecord) => (effectiveDate ? `${formatDate(effectiveDate, 'short')}${expirationDate ? ` to ${formatDate(expirationDate, 'short')}` : ''}` : null);

const Source = ({ record }: { record: PolicyRecord }) => (record.source === 'tarnfield' ? <Badge tone="teal">Created here</Badge> : <span className="text-xs text-muted">Existing</span>);

/** One group of rows for each record, so that its remark can use the full width. */
function RecordRows({ record }: { record: PolicyRecord }) {
  return (
    <tbody className="border-b border-line last:border-b-0 [&_td]:border-b-0">
      <tr>
        <Td rowSpan={record.notes ? 2 : 1} className="align-top whitespace-nowrap"><span className="ref">{record.recordId}</span><span className="block text-xs text-muted capitalize">{record.kind}</span></Td>
        <Td className="max-w-0 min-w-52"><span className="block truncate font-medium">{record.insured}</span><span className="block truncate text-xs text-muted">{record.address}</span></Td>
        <Td className="whitespace-nowrap">{record.status}</Td>
        <Td className="whitespace-nowrap text-ink-2">{term(record) ? <><span className="num">{term(record)}</span><span className="block w-max max-w-56 text-xs whitespace-normal text-muted">{record.lines.join(', ')}</span></> : <span className="text-muted">None</span>}</Td>
        <Td align="right">{record.premium === null ? <span className="text-muted">None</span> : formatMoney(record.premium)}</Td>
        <Td className="whitespace-nowrap"><Source record={record} /></Td>
      </tr>
      {record.notes ? <tr><Td colSpan={5} className="pt-0 pb-2.5 text-xs text-ink-2">{record.notes}</Td></tr> : null}
    </tbody>
  );
}

function RecordCard({ record }: { record: PolicyRecord }) {
  return (
    <li className="px-4 py-3">
      <div className="flex items-start justify-between gap-3"><p className="min-w-0 text-sm font-medium">{record.insured}</p><Source record={record} /></div>
      <p className="text-xs text-muted">{record.address}</p>
      <p className="num mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-ink-2">
        <span className="ref">{record.recordId}</span>
        <span><span className="capitalize">{record.kind}</span>, {record.status.toLowerCase()}</span>
        {term(record) ? <span>{term(record)}</span> : null}
        {record.premium === null ? null : <span>{formatMoney(record.premium)} premium</span>}
        {record.lines.length ? <span>{record.lines.join(', ')}</span> : null}
      </p>
      {record.notes ? <p className="mt-1 text-xs text-ink-2 max-md:line-clamp-3">{record.notes}</p> : null}
    </li>
  );
}
