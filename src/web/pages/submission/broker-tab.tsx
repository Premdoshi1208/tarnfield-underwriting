import { useState } from 'react';
import type { Message, SubmissionDetail } from '../../../shared/domain';
import { isDecided } from '../../../shared/workflow';
import { formatDateTime } from '../../lib/time';
import { Badge } from '../../ui/badge';
import { cn } from '../../ui/cn';
import { DocIcon } from '../../ui/domain';
import { Callout } from '../../ui/feedback';
import { BrokerLetter } from './broker-letter';
import { ReplyForm } from './broker-reply';
import { useEvidence } from './evidence';
import { awaitsReply, correspondence } from './letter';
import { useLetter } from './use-letter';

/** What a person has to do comes first, then the messages, the newest on top. */
export function BrokerTab({ detail }: { detail: SubmissionDetail }) {
  const letter = useLetter(detail);
  const isOpen = !isDecided(detail.summary.status);
  return (
    <div className="space-y-5 px-4 py-4 sm:px-5">
      <Callout tone="info">Correspondence is simulated. Approving a message records it here. No email leaves this application.</Callout>
      {awaitsReply(detail) ? <ReplyForm detail={detail} /> : null}
      {isOpen ? <BrokerLetter detail={detail} letter={letter} /> : null}
      <section aria-label="Correspondence">
        <h2 className="mb-2 text-base font-semibold">Correspondence</h2>
        <ol className="space-y-3">{correspondence(detail.messages).map((m) => <li key={m.id}><MessageCard message={m} detail={detail} /></li>)}</ol>
      </section>
    </div>
  );
}

function MessageCard({ message, detail }: { message: Message; detail: SubmissionDetail }) {
  const evidence = useEvidence();
  const [open, setOpen] = useState(true);
  const outbound = message.direction === 'outbound';
  const attachments = detail.documents.filter((d) => message.documentIds.includes(d.id) && d.kind !== 'email');
  return (
    <article data-testid="message" data-direction={message.direction} className={cn('rounded-lg border bg-surface shadow-card', outbound ? 'border-teal-line' : 'border-line')}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex w-full items-start justify-between gap-4 px-4 pt-3 pb-2 text-left">
        <span className="min-w-0"><span className="block truncate text-sm font-semibold">{message.subject}</span><span className="block truncate text-xs text-muted">{outbound ? `To ${message.to}` : `From ${message.from}`}</span></span>
        <span className="flex shrink-0 flex-col items-end gap-1"><span className="num text-xs text-muted">{formatDateTime(message.at)}</span>{outbound ? <Badge tone="teal">Recorded as sent</Badge> : null}</span>
      </button>
      {open ? <p className="px-4 pb-3 text-sm whitespace-pre-wrap text-ink-2">{message.body}</p> : null}
      {attachments.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5 border-t border-line px-4 py-2.5">
          {attachments.map((d) => <li key={d.id}><button type="button" onClick={() => evidence.openDocument(d.id)} className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line bg-raised px-2 text-xs hover:border-teal-line hover:bg-teal-tint"><DocIcon kind={d.kind} size={13} className="text-muted" />{d.filename}</button></li>)}
        </ul>
      ) : null}
      {outbound && message.approvedByName ? <p className="border-t border-line px-4 py-2 text-xs text-muted">Approved by {message.approvedByName}. {message.generatedBy === 'model' ? 'Drafted by AI.' : message.generatedBy === 'standard_text' ? 'Standard text, not edited.' : 'Written or edited by a person.'}</p> : null}
    </article>
  );
}
