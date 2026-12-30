import { MailCheck, MessageSquareReply, Paperclip, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { LIMITS } from '../../../shared/api';
import type { SubmissionDetail } from '../../../shared/domain';
import { formatBytes, plural } from '../../../shared/format';
import { api } from '../../lib/api';
import { ACCEPTED_FILES, attachFiles, chooseFiles } from '../../lib/attach';
import { useDraft } from '../../lib/drafts';
import { useBrokerReply, useSubmissionAction } from '../../lib/queries';
import { useSession } from '../../lib/session';
import { Button, IconButton } from '../../ui/button';
import { Callout, ErrorState, Skeleton } from '../../ui/feedback';
import { Field, Segmented, Textarea } from '../../ui/form';

interface ReplyDraft {
  /** Null until the person chooses. A prepared reply goes first where there is one. */
  source: 'prepared' | 'own' | null;
  body: string;
  files: File[];
}
const EMPTY: ReplyDraft = { source: null, body: '', files: [] };

export function ReplyForm({ detail }: { detail: SubmissionDetail }) {
  const { can, persona } = useSession();
  const id = detail.summary.id;
  const { data: prepared, error, refetch } = useBrokerReply(id, detail.replyAvailable);
  const [draft, setDraft] = useDraft(`${persona.id}/${id}/reply`, EMPTY);
  const { body, files } = draft;
  const source = detail.replyAvailable ? draft.source ?? 'prepared' : 'own';
  const change = (part: Partial<ReplyDraft>) => setDraft((current) => ({ ...current, ...part }));
  const [reading, setReading] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const reply = useSubmissionAction(id, async () => {
    const form = new FormData();
    const usePrepared = source === 'prepared';
    form.append('reply', JSON.stringify({ body: usePrepared ? prepared?.body ?? '' : body, includePrepared: usePrepared }));
    if (!usePrepared) await attachFiles(form, files, setReading);
    return api.form<SubmissionDetail>(`/api/submissions/${id}/broker-reply`, form);
  }, { success: 'Reply received. The submission is being prepared again.', onSuccess: () => setDraft(EMPTY) });
  if (!can('broker.simulate_reply')) return <Callout tone="info" title="Waiting for the broker">The request is recorded as sent. An assistant or underwriter can record the reply.</Callout>;
  const ready = source === 'prepared' ? Boolean(prepared?.available) : body.trim().length > 0;
  return (
    <section aria-label="Simulated broker reply" className="rounded-lg border border-line-strong bg-surface shadow-card">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div><h2 className="flex items-center gap-1.5 text-base font-semibold"><MailCheck size={16} strokeWidth={1.9} className="text-muted" aria-hidden />Waiting for {detail.summary.broker.company}</h2><p className="text-xs text-muted">Play the broker: deliver a reply and the agents process it.</p></div>
        {detail.replyAvailable ? <Segmented size="sm" label="Reply source" value={source} onChange={(next) => change({ source: next })} options={[{ value: 'prepared', label: 'Prepared reply' }, { value: 'own', label: 'Write your own' }]} /> : null}
      </header>
      <div className="px-4 py-3.5">
        {source === 'prepared' ? (
          !prepared ? (error ? <ErrorState title="The prepared reply could not be loaded" message={error.message} onRetry={() => void refetch()} className="py-4" /> : <Skeleton className="h-32" />) : (
            <div className="space-y-3">
              <p className="text-xs text-muted">From {prepared.from}</p>
              <p className="scroll-slim max-h-56 overflow-y-auto rounded-md border border-line bg-raised px-3 py-2.5 text-sm whitespace-pre-wrap text-ink-2">{prepared.body}</p>
              <ul className="space-y-1">{prepared.files.map((f) => <li key={f.filename} className="flex items-center gap-1.5 text-xs text-ink-2"><Paperclip size={13} className="text-muted" aria-hidden /><a href={f.url} target="_blank" rel="noreferrer" className="hover:text-teal hover:underline">{f.filename}</a><span className="num text-muted">{formatBytes(f.bytes)}</span></li>)}</ul>
            </div>
          )
        ) : (
          <div className="space-y-3">
            <Field label="Reply">{(p) => <Textarea {...p} rows={6} maxLength={LIMITS.maxEmailBody} value={body} onChange={(e) => change({ body: e.target.value })} placeholder="Both warehouses are fully sprinklered. The missing loss run is attached." />}</Field>
            <input ref={picker} type="file" multiple hidden accept={ACCEPTED_FILES} onChange={(e) => { const choice = chooseFiles(files, Array.from(e.target.files ?? [])); change({ files: choice.files }); for (const problem of choice.problems) toast.error(problem); e.target.value = ''; }} />
            <Button size="sm" icon={Paperclip} onClick={() => picker.current?.click()}>Attach documents</Button>
            {files.length ? <ul className="space-y-1">{files.map((f, i) => <li key={`${f.name}-${i}`} className="flex items-center gap-1.5 text-xs text-ink-2">{f.name}<span className="num text-muted">{formatBytes(f.size)}</span><IconButton icon={X} size="sm" label={`Remove ${f.name}`} onClick={() => change({ files: files.filter((other) => other !== f) })} /></li>)}</ul> : null}
          </div>
        )}
      </div>
      <footer className="flex items-center justify-between gap-3 rounded-b-lg border-t border-line bg-raised px-4 py-2.5">
        <span className="text-xs text-muted">{reading ?? (source === 'prepared' && prepared ? `${plural(prepared.files.length, 'attachment')} will be processed.` : 'Attachments are processed like any other document.')}</span>
        <Button variant="primary" icon={MessageSquareReply} disabled={!ready} loading={reply.isPending} onClick={() => reply.mutate(undefined)} data-testid="receive-reply">Receive reply</Button>
      </footer>
    </section>
  );
}
