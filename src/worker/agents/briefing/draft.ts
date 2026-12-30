/** The briefing while it is written and checked: a list of single sentences. */
import type { CiteId, SuggestedAction } from '../../../shared/domain';

export const SECTIONS = ['overview', 'exposure', 'claims', 'positives', 'concerns'] as const;
export type Section = (typeof SECTIONS)[number];

export interface DraftStatement {
  /** "exposure-2". Stays the same when the sentence is rewritten. */
  id: string;
  /** The reason belongs to the proposed step. */
  part: Section | 'headline' | 'reason';
  text: string;
  cites: CiteId[];
}

export interface BriefingDraft {
  statements: DraftStatement[];
  /** What the language model would do next. Code decides whether that follows from the file. */
  proposedAction: SuggestedAction;
}

/** A sentence that did not pass, and why. */
export interface Objection {
  statement: DraftStatement;
  problems: string[];
}
