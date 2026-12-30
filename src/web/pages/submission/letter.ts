/** The request to the broker: which letter counts now, and what becomes of text a person has not saved. */
import type { LetterOrigin, Message, SubmissionDetail, SubmissionStatus } from '../../../shared/domain';
import { isDecided } from '../../../shared/workflow';

export interface LetterText { subject: string; body: string }

export interface Letter extends LetterText {
  issueIds: readonly string[];
  /** The analysis whose open items it asks about. */
  analysisVersion: number;
  /** When a person saved it. Null for the generated letter. */
  savedAt: string | null;
  generatedBy: LetterOrigin;
}

/** What a person has written, and the letter they started from. */
export interface Edit {
  base: Letter;
  text: LetterText;
  /** What did not happen, when the server refused the text because another letter had taken the place of `base`. */
  refusal: string | null;
}

/** The letter on file: the saved draft, else the generated one. Empty when nothing has been drafted. */
export function currentLetter({ analysis, messages }: SubmissionDetail): Letter {
  const saved = messages.find((message) => message.status === 'draft');
  const letter = saved ?? analysis?.brokerDraft;
  return {
    subject: letter?.subject ?? '',
    body: letter?.body ?? '',
    issueIds: letter?.issueIds ?? [],
    analysisVersion: analysis?.version ?? 0,
    savedAt: saved?.at ?? null,
    generatedBy: letter?.generatedBy ?? 'human',
  };
}

export const isSameLetter = (a: Letter, b: Letter): boolean => a.analysisVersion === b.analysisVersion && a.savedAt === b.savedAt;

/** Spaces around a text do not count. They are not stored either. */
export const isSameText = (a: LetterText, b: LetterText): boolean => a.subject.trim() === b.subject.trim() && a.body.trim() === b.body.trim();

/**
 * What is left of an edit once the letter on file has changed. Text that was never changed, or that
 * is on file by now, gives way to the newest letter. Everything else stays until the person lets it go.
 */
export function remaining(edit: Edit, onFile: Letter): Edit | null {
  if (edit.refusal !== null || isSameLetter(edit.base, onFile)) return edit;
  return isSameText(edit.text, edit.base) || isSameText(edit.text, onFile) ? null : edit;
}

const TAKES_LETTER: readonly SubmissionStatus[] = ['needs_info', 'ready', 'returned', 'failed'];

/** Whether a request can go out now. Otherwise the file waits for the broker, for a senior or for its preparation. */
export const takesLetter = (status: SubmissionStatus): boolean => TAKES_LETTER.includes(status);

/** Everything sent and received, the newest first. */
export const correspondence = (messages: readonly Message[]): Message[] => messages.filter((message) => message.status !== 'draft').sort((a, b) => b.at.localeCompare(a.at));

/** The team wrote last, so an answer is still open. The status does not always say so: a rerun can find new items. */
export function awaitsReply({ messages, summary }: SubmissionDetail): boolean {
  if (isDecided(summary.status) || summary.status === 'processing') return false;
  return correspondence(messages)[0]?.direction === 'outbound';
}
