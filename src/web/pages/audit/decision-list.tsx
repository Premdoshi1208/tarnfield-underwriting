/** Every decision a person recorded. A referral and the answer to it are two rows, each with its own author and authority. */
import { Download } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import type { DecisionRow } from '../../../shared/api';
import type { DecisionType } from '../../../shared/domain';
import { formatCompactMoney, plural } from '../../../shared/format';
import { personById, ROLE_LABEL } from '../../../shared/people';
import { DECISION_PAST } from '../../../shared/workflow';
import { useAddressField, useAddressParams } from '../../lib/address';
import { useDecisions } from '../../lib/queries';
import { formatDateTime, formatDateTimeFull, formatDay, formatTime } from '../../lib/time';
import { Button, IconButton } from '../../ui/button';
import { Avatar, Money, SuggestionTag } from '../../ui/domain';
import { EmptyState, ErrorState, Skeleton } from '../../ui/feedback';
import { SearchInput, Select } from '../../ui/form';
import { Table, TableCaption, TableWrap, Td, Th, Tr } from '../../ui/table';
import { save } from './save';

const OVERRIDDEN = 'overridden';

const matches = (d: DecisionRow, q: string, show: string): boolean =>
  (!show || (show === OVERRIDDEN ? d.disagreedWithSuggestion : d.type === show))
  && [d.insured, d.submissionId, d.decidedByName, ROLE_LABEL[d.decidedByRole]].join(' ').toLowerCase().includes(q.trim().toLowerCase());

export function DecisionList() {
  const [params, change] = useAddressParams();
  const { data, error, refetch } = useDecisions();
  const search = useAddressField('q', (q) => change({ q }));
  const show = params.get('show') ?? '';

  if (error && !data) return <ErrorState message={error.message} onRetry={() => void refetch()} />;
  if (!data) return <div className="space-y-2 p-4">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-10" />)}</div>;
  if (data.decisions.length === 0) return <EmptyState title="No decisions yet">Quotes, declines and referrals are listed here with their reports.</EmptyState>;

  const rows = data.decisions.filter((d) => matches(d, search.value, show));
  const overridden = show === OVERRIDDEN ? 0 : rows.filter((d) => d.disagreedWithSuggestion).length;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
        <SearchInput aria-label="Search decisions" placeholder="Insured, reference or person" {...search} className="w-full sm:w-64" />
        <Select aria-label="Decisions to show" value={show} onChange={(e) => change({ show: e.target.value })}>
          <option value="">All decisions</option>
          {(Object.keys(DECISION_PAST) as DecisionType[]).map((type) => <option key={type} value={type}>{DECISION_PAST[type]}</option>)}
          <option value={OVERRIDDEN}>Suggestion overridden</option>
        </Select>
        {search.value || show ? <Button size="sm" variant="ghost" onClick={() => change({ q: null, show: null })}>Clear</Button> : null}
        <span role="status" className="num ml-auto text-xs text-muted">{plural(rows.length, 'decision')}{overridden > 0 ? `, ${overridden} overridden` : ''}</span>
      </div>
      {rows.length === 0 ? <EmptyState title="No decision matches">Try a shorter search or show all decisions.</EmptyState> : (
        <>
          <TableWrap className="hidden xl:block">
            <Table>
              <TableCaption>Decisions, newest first</TableCaption>
              <thead><tr><Th>Decided</Th><Th className="w-full">Submission</Th><Th>Decision</Th><Th>Suggestion at the time</Th><Th>Decided by</Th><Th align="right">Insured value</Th><Th align="right" className="max-[1400px]:pl-0">Authority limit</Th><Th className="pl-0"><span className="sr-only">Report</span></Th></tr></thead>
              <tbody>{rows.map((d) => <DecisionTableRow key={d.id} d={d} />)}</tbody>
            </Table>
          </TableWrap>
          <ul className="divide-y divide-line xl:hidden">{rows.map((d) => <DecisionCard key={d.id} d={d} />)}</ul>
        </>
      )}
    </>
  );
}

const linkTo = (d: DecisionRow) => `/submissions/${d.submissionId}?tab=decision`;

function DecisionTableRow({ d }: { d: DecisionRow }) {
  const navigate = useNavigate();
  return (
    <Tr interactive data-testid="decision-row" onClick={() => void navigate(linkTo(d))}>
      <Td className="num whitespace-nowrap" title={formatDateTimeFull(d.at)}>{formatDay(d.at)}<span className="block text-xs text-muted">{formatTime(d.at)}</span></Td>
      <Td className="max-w-0 min-w-40"><Link to={linkTo(d)} onClick={(e) => e.stopPropagation()} title={d.insured} className="block truncate rounded-xs font-medium hover:text-teal">{d.insured}</Link><span className="block text-xs text-muted"><span className="ref">{d.submissionId}</span></span></Td>
      <Td className="font-medium max-[1400px]:min-w-26 min-[1400px]:whitespace-nowrap">{DECISION_PAST[d.type]}<span className="block text-xs font-normal whitespace-nowrap text-muted">Guide {d.guideVersion}</span></Td>
      <Td><Suggestion d={d} /></Td>
      <Td className="whitespace-nowrap"><span className="flex items-center gap-2"><Avatar person={personById(d.decidedBy)} size={24} /><span>{d.decidedByName}<span className="block text-xs text-muted">{ROLE_LABEL[d.decidedByRole]}</span></span></span></Td>
      <Td align="right"><Money value={d.tivAtDecision} compact className="font-medium" /></Td>
      <Td align="right" className="max-[1400px]:pl-0"><Money value={d.authorityLimit} compact className="text-ink-2" /></Td>
      <Td align="right" className="pl-0" onClick={(e) => e.stopPropagation()}><Report d={d} /></Td>
    </Tr>
  );
}

/** The same facts below the width of a laptop: three groups side by side on a tablet, one under the other on a phone. */
function DecisionCard({ d }: { d: DecisionRow }) {
  return (
    <li data-testid="decision-card" className="relative grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-2.5 px-4 py-3 text-sm md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1.1fr)_auto]">
      <div>
        <Link to={linkTo(d)} className="block truncate font-medium outline-offset-[-2px] after:absolute after:inset-0">{d.insured}</Link>
        <p className="text-xs text-muted"><span className="ref">{d.submissionId}</span> · <span className="num">{formatCompactMoney(d.tivAtDecision)}</span> insured value</p>
      </div>
      <div className="max-md:col-span-2">
        <p><span className="font-medium">{DECISION_PAST[d.type]}</span> <span className="num text-xs text-muted">{formatDateTime(d.at)}</span></p>
        <div className="flex gap-1.5"><span className="text-xs leading-5 text-muted">Suggested</span><Suggestion d={d} /></div>
      </div>
      <div className="flex items-center gap-2 max-md:col-span-2">
        <Avatar person={personById(d.decidedBy)} size={24} />
        <div><p>{d.decidedByName}</p><p className="num text-xs text-muted">{ROLE_LABEL[d.decidedByRole]}, limit {formatCompactMoney(d.authorityLimit)}</p></div>
      </div>
      <span className="relative max-md:col-start-2 max-md:row-start-1"><Report d={d} /></span>
    </li>
  );
}

function Suggestion({ d }: { d: DecisionRow }) {
  return (
    <span className="flex flex-col items-start">
      <SuggestionTag action={d.suggestionAtDecision} />
      {d.disagreedWithSuggestion ? <span className="text-2xs font-medium text-amber" title={d.overrideReason ?? undefined}>Overridden</span> : null}
    </span>
  );
}

function Report({ d }: { d: DecisionRow }) {
  return <IconButton icon={Download} size="sm" label={`Report for ${d.submissionId}`} onClick={() => save(`/api/submissions/${d.submissionId}/report.pdf`, `${d.submissionId}-report.pdf`)} />;
}
