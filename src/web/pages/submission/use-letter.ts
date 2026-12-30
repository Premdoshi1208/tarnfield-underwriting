import { useEffect } from 'react';
import type { SubmissionDetail } from '../../../shared/domain';
import { useDraft } from '../../lib/drafts';
import { useSession } from '../../lib/session';
import { currentLetter, isSameLetter, isSameText, remaining, type Edit, type Letter, type LetterText } from './letter';

export interface LetterState {
  /** The person's own text, or the letter on file while nothing is unsaved. */
  shown: Edit;
  isChanged: boolean;
  /** The letter on file, when it is not the one this text started from. */
  newer: Letter | null;
  change: (text: Partial<LetterText>) => void;
  /** Puts an edit back on screen as it was. */
  keep: (edit: Edit) => void;
  /** Lets go of the text and returns to the letter on file. */
  drop: () => void;
}

export function useLetter(detail: SubmissionDetail): LetterState {
  const { persona } = useSession();
  const [stored, setStored] = useDraft<Edit | null>(`${persona.id}/${detail.summary.id}/letter`, null);
  const onFile = currentLetter(detail);
  const edit = stored && remaining(stored, onFile);
  // An edit that has given way must not come back when the letter on file changes once more.
  useEffect(() => { if (edit !== stored) setStored(edit); }, [edit, stored, setStored]);
  const shown: Edit = edit ?? { base: onFile, text: { subject: onFile.subject, body: onFile.body }, refusal: null };
  return {
    shown,
    isChanged: !isSameText(shown.text, shown.base),
    newer: isSameLetter(shown.base, onFile) ? null : onFile,
    change: (text) => setStored({ ...shown, text: { ...shown.text, ...text } }),
    keep: setStored,
    drop: () => setStored(null),
  };
}
