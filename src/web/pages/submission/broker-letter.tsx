import { Check, Copy, PencilLine, Send, Undo2, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import type { BrokerDraftRequest } from '../../../shared/api';
import type { Analysis, SubmissionDetail, SubmissionStatus } from '../../../shared/domain';
import { api, ApiError, errorMessage } from '../../lib/api';
import { keys, queryClient, useSubmissionAction } from '../../lib/queries';
import { useSession } from '../../lib/session';
import { Button } from '../../ui/button';
import { AiMark } from '../../ui/domain';
import { Callout } from '../../ui/feedback';
import { Field, Input, Textarea } from '../../ui/form';
import { awaitsReply, currentLetter, isSameLetter, takesLetter, type Edit, type Letter } from './letter';
import { Notice } from './notice';
import type { LetterState } from './use-letter';
import { useSubmissionView } from './view';

interface Props { detail: SubmissionDetail; letter: LetterState }

const openAsks = (analysis: Analysis | null) => analysis?.issues.filter((issue) => issue.status === 'open' && issue.brokerAsk) ?? [];

/** The request to the broker. Unsaved text stays on screen, also while it cannot be sent. */
export function BrokerLetter({ detail, letter }: Props) {
  const { can } = useSession();
  const { analysis, summary } = detail;
  const { status, broker, subject } = summary;
  if (letter.isChanged || (takesLetter(status) && letter.shown.text.body)) return <LetterEditor detail={detail} letter={letter} />;
  if (status === 'received') return <NoLetter>This submission has not been prepared yet. Preparation finds what is missing and drafts the request.</NoLetter>;
  if (status === 'referred' && !awaitsReply(detail)) return <NoLetter>This submission is with a senior underwriter, who can request information from the Decision tab.</NoLetter>;
  if (!takesLetter(status)) return null;
  const write = () => letter.change({ subject: `Re: ${subject}`, body: `Hello ${broker.contact.split(' ')[0]},\n\n` });
  return (
    <NoLetter action={can('broker.edit') ? <Button icon={PencilLine} onClick={write}>Write a message</Button> : null}>
      {!analysis ? 'No request was drafted, because the preparation did not finish.' : openAsks(analysis).length === 0 ? 'Nothing needs to be asked of the broker.' : 'No request has been drafted for the open items.'}
    </NoLetter>
  );
}

function NoLetter({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-line-strong px-4 py-3.5">
      <p className="text-sm text-ink-2">{children}</p>
      {action}
    </div>
  );
}

/** Why text that a person was writing cannot go out at the moment. */
const HELD: Partial<Record<SubmissionStatus, string>> = {
  processing: 'This submission is being prepared again. You can save or send your text when that has finished.',
  awaiting_broker: 'A request was sent while you were writing, and your text is not part of it. Another one can follow after the reply.',
  referred: 'This submission was referred while you were writing. Only a senior underwriter can ask the broker now, from the Decision tab.',
};

function LetterEditor({ detail, letter }: Props) {
  const { can } = useSession();
  const { id, broker, status } = detail.summary;
  const { shown, isChanged, newer } = letter;
  const { base, text } = shown;
  const asks = openAsks(detail.analysis);

  const path = `/api/submissions/${id}/broker-draft`;
  const save = useSubmissionAction(id, (edit: Edit) => api.put<SubmissionDetail>(path, requestFor(edit)), { success: 'Draft saved.', onError: refused('The draft was not saved.') });
  const approve = useSubmissionAction(id, (edit: Edit) => api.post<SubmissionDetail>(`${path}/approve`, requestFor(edit)), { success: 'Request approved and recorded as sent.', onSuccess: () => letter.drop(), onError: refused('The request was not sent.') });

  /** The newer letter is fetched first, so that the notice can offer it. Any other refusal has nothing to do with this text. */
  function refused(outcome: string) {
    return async (error: Error, edit: Edit) => {
      if (error instanceof ApiError && (error.code === 'stale_analysis' || error.code === 'conflict')) {
        await queryClient.refetchQueries({ queryKey: keys.submission(id), exact: true });
        const now = queryClient.getQueryData<SubmissionDetail>(keys.submission(id));
        if (now && !isSameLetter(edit.base, currentLetter(now))) return letter.keep({ ...edit, refusal: outcome });
      }
      toast.error(errorMessage(error));
    };
  }

  const letGo = (message: string) => {
    letter.drop();
    toast.success(message, { action: { label: 'Undo', onClick: () => letter.keep(shown) } });
  };

  const editable = can('broker.edit');
  const isBusy = save.isPending || approve.isPending;
  const isBlocked = !takesLetter(status) || newer !== null || !text.subject.trim() || !text.body.trim();
  const covered = new Set(base.issueIds);
  return (
    <section aria-label="Broker request" className="rounded-lg border border-line-strong bg-surface shadow-card">
      <header className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0"><h2 className="text-base font-semibold">Information request</h2><p className="text-xs text-muted">To {broker.contact}, {broker.email}</p></div>
        <span className="shrink-0 text-2xs font-medium text-muted">{base.body && base.savedAt === null && !isChanged ? (base.generatedBy === 'standard_text' ? 'Standard text' : <AiMark title="Drafted from the open items. It was checked so it does not reveal appetite, authority or internal assessment.">Drafted by AI</AiMark>) : 'Edited'}</span>
      </header>
      <div className="space-y-3 px-4 py-3.5">
        <Field label="Subject">{(p) => <Input {...p} value={text.subject} maxLength={300} readOnly={!editable || isBusy} onChange={(e) => letter.change({ subject: e.target.value })} />}</Field>
        <Field label="Message">{(p) => <Textarea {...p} data-testid="broker-body" rows={Math.min(22, Math.max(10, text.body.split('\n').length + 2))} maxLength={10_000} value={text.body} readOnly={!editable || isBusy} onChange={(e) => letter.change({ body: e.target.value })} />}</Field>
        {asks.length > 0 ? (
          <div className="rounded-md border border-line bg-raised px-3 py-2.5">
            <p className="text-xs font-medium text-ink-2">Open items this request should cover</p>
            <ul className="mt-1.5 space-y-1">{asks.map((issue) => <AskedItem key={issue.id} id={issue.id} title={issue.title} isCovered={covered.has(issue.id)} />)}</ul>
          </div>
        ) : null}
        {!takesLetter(status) ? <Callout role="status">{HELD[status]}</Callout> : newer ? <NewerLetter newer={newer} letter={letter} onLoad={() => letGo(newer.body ? 'The newer letter is loaded.' : 'The letter was discarded.')} /> : null}
      </div>
      <footer className="flex flex-wrap items-center gap-2 rounded-b-lg border-t border-line bg-raised px-4 py-2.5">
        <Button size="sm" variant="ghost" icon={Copy} onClick={() => void navigator.clipboard.writeText(`${text.subject}\n\n${text.body}`).then(() => toast.success('Message copied.'))}>Copy</Button>
        {isChanged && !newer && editable ? <Button size="sm" variant="ghost" icon={Undo2} disabled={isBusy} onClick={() => letGo('Your changes were discarded.')}>Discard changes</Button> : null}
        <span className="mr-auto" />
        {editable ? <Button disabled={isBlocked || isBusy || !isChanged} loading={save.isPending} onClick={() => save.mutate(shown)}>Save draft</Button> : null}
        {can('broker.approve') ? <Button variant="primary" icon={Send} className="max-sm:w-full" disabled={isBlocked || isBusy} loading={approve.isPending} onClick={() => approve.mutate(shown)} data-testid="approve-request">Approve and record as sent</Button> : <span className="text-xs text-muted">Your role can read but not send.</span>}
      </footer>
    </section>
  );
}

/** Says which letter the text was written for, so the server can tell when another one has replaced it. */
const requestFor = ({ base, text }: Edit): BrokerDraftRequest => ({ ...text, analysisVersion: base.analysisVersion, draftSavedAt: base.savedAt });

function AskedItem({ id, title, isCovered }: { id: string; title: string; isCovered: boolean }) {
  const view = useSubmissionView();
  return (
    <li className="flex items-start gap-1.5 text-xs text-ink-2">
      {isCovered ? <Check size={13} strokeWidth={2.4} className="mt-0.5 shrink-0 text-teal" aria-label="Covered" /> : <X size={13} strokeWidth={2.4} className="mt-0.5 shrink-0 text-amber" aria-label="Not covered" />}
      <button type="button" onClick={() => view.go('issues', { focus: id })} className="rounded-xs text-left hover:text-teal">{title}</button>
    </li>
  );
}

function NewerLetter({ newer, letter, onLoad }: { newer: Letter; letter: LetterState; onLoad: () => void }) {
  const { base, refusal } = letter.shown;
  const reason = newer.analysisVersion === base.analysisVersion ? 'A colleague changed this letter in the meantime.'
    : newer.body ? `Version ${newer.analysisVersion} has a newer letter, because the open items changed.`
    : `Version ${newer.analysisVersion} has nothing left to ask the broker.`;
  return (
    <Notice
      tone="warning"
      role={refusal ? 'alert' : 'status'}
      title={refusal}
      actions={<Button size="sm" onClick={onLoad} data-testid="load-newer-letter">{newer.body ? 'Load the newer letter' : 'Discard this letter'}</Button>}
    >
      {reason}{letter.isChanged ? ` Your text stays here until you ${newer.body ? 'load it' : 'discard it'}.` : ''}
    </Notice>
  );
}
