/** One submission in the inbox: a table row from tablets up, a card on a phone. Both show the same facts. */
import { Copy, Paperclip } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import type { SubmissionSummary } from '../../../shared/domain';
import { formatDate, plural } from '../../../shared/format';
import { personById } from '../../../shared/people';
import { formatDateTime, formatInboxTime } from '../../lib/time';
import { Avatar, IssueSummary, Money, PersonTag, StatusPill, submissionName, SuggestionTag } from '../../ui/domain';
import { Checkbox } from '../../ui/form';
import { Td, Tr } from '../../ui/table';
import { Due } from '../overview/overview-page';

const SHORT_LINE: Array<[RegExp, string]> = [[/general liab/i, 'GL'], [/prop/i, 'Property'], [/equipment/i, 'EB'], [/inland/i, 'IM']];
/** The abbreviations underwriters use, so that every row stays on one line. */
const shortCoverage = (lines: string[]) => lines.map((line) => SHORT_LINE.find(([pattern]) => pattern.test(line))?.[1] ?? line).join(', ');

/** The columns for the email share one cell, and so do status and issues, so that a row stays readable without scrolling sideways. */
export function InboxRow({ s, now, selected, onSelect }: { s: SubmissionSummary; now: Date; selected: boolean; onSelect: (on: boolean) => void }) {
  const navigate = useNavigate();
  const assistant = personById(s.assistantId);
  const underwriter = personById(s.underwriterId);
  return (
    <Tr interactive selected={selected} data-testid="inbox-row" data-id={s.id} onClick={() => void navigate(`/submissions/${s.id}`)}>
      <Td className="w-9 pr-0" onClick={(e) => e.stopPropagation()}><Checkbox aria-label={`Select ${submissionName(s)}`} checked={selected} onCheckedChange={(on) => onSelect(on === true)} /></Td>
      <Td colSpan={2} className="max-w-0 min-w-52">
        <span className="flex items-baseline gap-3">
          <Link to={`/submissions/${s.id}`} onClick={(e) => e.stopPropagation()} className="min-w-0 flex-1 truncate rounded-xs font-medium hover:text-teal">{s.insured}</Link>
          <span className="num shrink-0 text-xs text-muted" title={formatDateTime(s.receivedAt)}>{formatInboxTime(s.receivedAt, now)}</span>
        </span>
        <Email s={s} />
        <span className="flex items-center gap-3 text-xs text-muted"><span className="min-w-0 flex-1 truncate" title={sender(s)}><span className="ref">{s.id}</span> · {sender(s)}</span><Attachments count={s.attachmentCount} /></span>
        <DuplicateMark s={s} />
      </Td>
      <Td colSpan={2} className="whitespace-nowrap"><StatusPill status={s.status} /><span className="mt-1 block"><IssueSummary issues={s.issues} checked={s.analysisVersion > 0} none="No issues" /></span></Td>
      <Td align="right" className="pl-0"><Money value={s.tiv} compact className="font-medium" />{s.locationCount ? <span className="block text-xs text-muted">{plural(s.locationCount, 'location')}</span> : null}</Td>
      <Td className="whitespace-nowrap text-ink-2 max-xl:hidden" title={s.coverageLines.join(', ')}>{s.effectiveDate ? <span className="num">{formatDate(s.effectiveDate, 'short')}</span> : <span className="text-muted">Not known</span>}<span className="block text-xs text-muted">{shortCoverage(s.coverageLines)}</span></Td>
      <Td><SuggestionTag action={s.suggestion} className="max-[1400px]:w-32 max-[1400px]:whitespace-normal" />{s.overridden ? <span className="block text-2xs font-medium text-amber">Overridden</span> : null}</Td>
      <Td className="max-xl:hidden"><span className="flex items-center -space-x-1" title={[assistant?.name, underwriter?.name].filter(Boolean).join(' and ') || 'Unassigned'}><Avatar person={assistant} size={24} /><Avatar person={underwriter} size={24} /><span className="sr-only">{[assistant?.name, underwriter?.name].filter(Boolean).join(' and ') || 'Unassigned'}</span></span></Td>
      <Td align="right" className="pl-0"><Due s={s} now={now} /></Td>
    </Tr>
  );
}

export function InboxCard({ s, now }: { s: SubmissionSummary; now: Date }) {
  return (
    <li>
      <Link to={`/submissions/${s.id}`} className="block px-4 py-3 outline-offset-[-2px]">
        <span className="flex items-baseline justify-between gap-3"><span className="min-w-0 truncate font-medium">{s.insured}</span><Due s={s} now={now} /></span>
        <Email s={s} />
        <span className="flex items-center gap-3 text-xs text-muted"><span className="min-w-0 flex-1 truncate">{sender(s)}</span><span className="num">{formatInboxTime(s.receivedAt, now)}</span><Attachments count={s.attachmentCount} /></span>
        <DuplicateMark s={s} />
        <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5"><StatusPill status={s.status} /><Money value={s.tiv} compact className="text-sm font-medium" /><IssueSummary issues={s.issues} checked={s.analysisVersion > 0} none="No issues" /><span className="ref ml-auto text-muted">{s.id}</span></span>
        <span className="mt-2 flex items-center justify-between gap-3"><SuggestionTag action={s.suggestion} /><PersonTag id={s.assistantId} size={18} /></span>
      </Link>
    </li>
  );
}

const sender = ({ broker }: SubmissionSummary) => `${broker.contact}, ${broker.company}`;

/** One line: the subject, then the first words of the email. When there is no room for some of them, they wrap out of sight. */
function Email({ s }: { s: SubmissionSummary }) {
  return (
    <span className="flex h-5 flex-wrap gap-x-2 overflow-hidden text-sm" title={s.subject}>
      <span className="max-w-full truncate text-ink-2">{s.subject}</span>
      <span className="min-w-20 flex-1 truncate text-muted">{s.preview}</span>
    </span>
  );
}

function Attachments({ count }: { count: number }) {
  if (count === 0) return null;
  const label = plural(count, 'attachment');
  return <span className="num inline-flex shrink-0 items-center gap-1" title={label}><Paperclip size={12} strokeWidth={1.8} aria-hidden /><span aria-hidden>{count}</span><span className="sr-only">{label}</span></span>;
}

function DuplicateMark({ s }: { s: SubmissionSummary }) {
  if (s.duplicateIds.length === 0) return null;
  return <span className="mt-0.5 flex items-center gap-1 text-2xs font-medium text-amber"><Copy size={11} aria-hidden />Possible duplicate of {s.duplicateIds[0]}</span>;
}
