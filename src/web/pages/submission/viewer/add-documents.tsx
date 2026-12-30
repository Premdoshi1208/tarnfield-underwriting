import { FilePlus2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import type { SubmissionDetail } from '../../../../shared/domain';
import { isDecided } from '../../../../shared/workflow';
import { api } from '../../../lib/api';
import { ACCEPTED_FILES, attachFiles, chooseFiles } from '../../../lib/attach';
import { useSubmissionAction } from '../../../lib/queries';
import { useSession } from '../../../lib/session';
import { Button } from '../../../ui/button';

/** For a document that arrived some other way than by email. The submission is prepared again with it. */
export function AddDocuments({ detail: { summary } }: { detail: SubmissionDetail }) {
  const { can } = useSession();
  const picker = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState<string | null>(null);
  const add = useSubmissionAction(summary.id, async (files: File[]) => {
    const form = new FormData();
    await attachFiles(form, files, setReading);
    return api.form<SubmissionDetail>(`/api/submissions/${summary.id}/documents`, form);
  }, { success: 'Documents added. The submission is being prepared again.' });
  if (!can('submission.analyze') || isDecided(summary.status)) return null;

  const choose = (incoming: File[]) => {
    const { files, problems } = chooseFiles([], incoming);
    for (const problem of problems) toast.error(problem);
    if (files.length > 0) add.mutate(files);
  };
  return (
    <div className="flex shrink-0 items-center border-l border-line px-1.5">
      <input ref={picker} type="file" multiple hidden data-testid="add-documents" accept={ACCEPTED_FILES} onChange={(e) => { choose(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
      <Button size="sm" variant="ghost" icon={FilePlus2} loading={add.isPending} disabled={summary.status === 'processing'} onClick={() => picker.current?.click()}>{reading ? <span role="status" className="max-w-64 truncate" title={reading}>{reading}</span> : 'Add'}<span className="sr-only"> documents</span></Button>
    </div>
  );
}
