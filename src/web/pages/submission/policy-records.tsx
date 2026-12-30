import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { PolicyRecord } from '../../../shared/domain';
import { formatDate, formatMoney, plural } from '../../../shared/format';
import { Badge, type Tone } from '../../ui/badge';
import { cn } from '../../ui/cn';
import { isSameName } from './same-name';

const OPEN_RECORDS = 3;

const KIND: Record<PolicyRecord['kind'], string> = { client: 'Client', policy: 'Policy', submission: 'Submission' };

/** What an underwriter should notice before deciding. Any other status is only information. */
const STATUS_TONE: Record<string, Tone> = { 'In force': 'teal', Declined: 'amber', Cancelled: 'amber' };

/** One sentence for the head of the panel. */
export function recordsFound(insured: string, records: PolicyRecord[]): string {
  const same = records.filter((record) => isSameName(record.insured, insured)).length;
  const similar = records.length - same;
  if (similar === 0) return same > 0 ? `${plural(same, 'existing record')} for this insured.` : 'No existing record for this insured.';
  return same > 0 ? `${plural(same, 'existing record')} for this insured and ${similar} with a similar name.` : `No existing record for this insured, but ${similar} with a similar name.`;
}

/** The lookup goes by name and address, so a record can belong to another business. Its name is always shown. */
export function PolicyRecords({ insured, records }: { insured: string; records: PolicyRecord[] }) {
  const [showAll, setShowAll] = useState(false);
  if (records.length === 0) return null;
  return (
    <div className="border-t border-line">
      <ul className="divide-y divide-line">
        {(showAll ? records : records.slice(0, OPEN_RECORDS)).map((record) => <Record key={record.recordId} record={record} isSimilar={!isSameName(record.insured, insured)} />)}
      </ul>
      {records.length > OPEN_RECORDS ? (
        <button type="button" aria-expanded={showAll} onClick={() => setShowAll((all) => !all)} className="flex w-full items-center gap-1 rounded-b-lg border-t border-line px-4 py-2 text-xs font-medium text-teal outline-offset-[-2px] hover:bg-raised">
          <ChevronDown size={12} aria-hidden className={cn('transition-transform', showAll && 'rotate-180')} />{showAll ? 'Show fewer' : `Show all ${records.length} records`}
        </button>
      ) : null}
    </div>
  );
}

function Record({ record, isSimilar }: { record: PolicyRecord; isSimilar: boolean }) {
  const { effectiveDate, expirationDate, premium, submissionId } = record;
  return (
    <li data-testid="policy-record" className="px-4 py-2.5">
      <div className="flex items-start justify-between gap-3">
        <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">{record.insured}{isSimilar ? <Badge tone="amber">Similar name</Badge> : null}</p>
        <Badge tone={STATUS_TONE[record.status] ?? 'neutral'}>{record.status}</Badge>
      </div>
      <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted">
        <span className="ref text-ink-2">{record.recordId}</span>
        <span>{KIND[record.kind]}</span>
        {effectiveDate ? <span className="num">{formatDate(effectiveDate, 'short')}{expirationDate ? ` to ${formatDate(expirationDate, 'short')}` : ''}</span> : null}
        {premium !== null ? <span className="num">{formatMoney(premium)} premium</span> : null}
        {submissionId ? <Link to={`/submissions/${submissionId}`} className="rounded-xs text-teal hover:underline">From {submissionId}</Link> : null}
      </p>
      {record.notes ? <p className="mt-1 text-xs text-ink-2">{record.notes}</p> : null}
    </li>
  );
}
