import { useState } from 'react';
import type { Issue, SubmissionDetail } from '../../../shared/domain';
import { Button } from '../../ui/button';
import { Callout } from '../../ui/feedback';
import { Field, Textarea } from '../../ui/form';
import { Dialog } from '../../ui/overlay';
import { resolutionNote } from './resolution';
import { useReviewedChange } from './use-reviewed-change';

/** The server takes no more than this. */
const MAX_NOTE_LENGTH = 1000;

export function AcceptDialog({ detail, issue, onClose }: { detail: SubmissionDetail; issue: Issue; onClose: () => void }) {
  const [note, setNote] = useState('');
  const { file, errors, setErrors, send, isPending } = useReviewedChange(detail, `issues/${encodeURIComponent(issue.id)}/accept`, { success: 'Accepted. The suggestion is being recomputed.', onSuccess: onClose });
  const analysis = file.analysis!;
  const current = analysis.issues.find((candidate) => candidate.id === issue.id);
  const isOpen = current?.status === 'open';
  const submit = () => (note.trim().length < 8 ? setErrors({ note: 'Explain why this is acceptable.' }) : send({ note }));
  return (
    <Dialog
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title="Accept this item"
      description="Your name and note go on the record. The item stops blocking the file but stays visible to the underwriter."
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={isPending} disabled={!isOpen} onClick={submit}>Accept item</Button></>}
    >
      <div className="space-y-4">
        {errors.form ? <Callout tone="danger" role="alert">{errors.form}</Callout> : null}
        <div data-testid="item-on-file" className="rounded-md border border-line bg-raised px-3 py-2.5 text-sm">
          <p className="font-medium">{(current ?? issue).title}</p>
          <p className="mt-0.5 text-xs text-ink-2">{!current ? `Version ${analysis.version} no longer has this item.` : current.resolution ? resolutionNote(current.resolution) : current.detail}</p>
        </div>
        <Field label="Why is this acceptable?" required error={errors.note ?? null}>{(p) => <Textarea {...p} rows={3} maxLength={MAX_NOTE_LENGTH} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      </div>
    </Dialog>
  );
}
