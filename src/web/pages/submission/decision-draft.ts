/** What a person has entered on the decision form and not recorded yet. */
import type { DecisionType, SubmissionDetail } from '../../../shared/domain';
import { useDraft } from '../../lib/drafts';
import { useSession } from '../../lib/session';

export interface DecisionDraft {
  type: DecisionType | null;
  reason: string;
  overrideReason: string;
  conditions: readonly string[];
  /** Typed as a condition, not added to the list yet. */
  nextCondition: string;
  acknowledged: readonly string[];
  /** The newest analysis the person knows of. A later one has to be pointed out. */
  knownVersion: number;
  /** Why the last attempt to record this was turned down. */
  refusal: string | null;
}

export interface DecisionDraftState {
  draft: DecisionDraft;
  change: (part: Partial<DecisionDraft>) => void;
  clear: () => void;
}

const EMPTY: DecisionDraft = { type: null, reason: '', overrideReason: '', conditions: [], nextCondition: '', acknowledged: [], knownVersion: 0, refusal: null };

export function useDecisionDraft({ summary, analysis }: SubmissionDetail): DecisionDraftState {
  const { persona } = useSession();
  const [draft, setDraft] = useDraft(`${persona.id}/${summary.id}/decision`, EMPTY);
  const onScreen = analysis?.version ?? 0;
  return {
    draft,
    change: (part) => setDraft((current) => ({ ...(current === EMPTY ? { ...EMPTY, knownVersion: onScreen } : current), ...part })),
    clear: () => setDraft(EMPTY),
  };
}

export const MAX_CONDITIONS = 10;

/** The same condition counts once. */
export function withCondition(conditions: readonly string[], text: string): readonly string[] {
  const condition = text.trim();
  return condition && !conditions.includes(condition) ? [...conditions, condition] : conditions;
}
