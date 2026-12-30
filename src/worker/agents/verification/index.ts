/** Agent 7: whether everything that was written is supported. It did not write any of it. */
import { plural } from '../../../shared/format';
import type { DraftStatement } from '../briefing/draft';
import type { RequestDraft } from '../broker/draft';
import type { EvidenceItem } from '../case/evidence';
import type { StepContext } from '../run/step-context';
import type { StepReport } from '../run/tracker';
import type { RequestFacts, RequestObjection } from './check-request';
import { checkRequest } from './check-request';
import type { CheckedStatement } from './check-statements';
import { checkStatements, isSupported } from './check-statements';

export interface Review {
  /** Null when no model could judge them. */
  statements: CheckedStatement[] | null;
  request: { draft: RequestDraft; objections: RequestObjection[] | null } | null;
}

export interface VerificationInput {
  statements: DraftStatement[] | null;
  request: RequestDraft | null;
  facts: RequestFacts;
  evidence: EvidenceItem[];
  /** Results of the round before. What has not changed since is not judged again. */
  earlier: Review | null;
  /** What does not pass now is taken out. */
  isLastRound: boolean;
}

export async function runVerification({ statements, request, facts, evidence, earlier, isLastRound }: VerificationInput, context: StepContext): Promise<StepReport & { review: Review }> {
  const { models, attempt } = context;
  const known = earlier?.statements ?? [];
  const isKnown = (statement: DraftStatement) => known.some((checked) => checked.statement === statement);
  const [fresh, objections] = await Promise.all([
    attempt(async () => (statements ? checkStatements(statements.filter((each) => !isKnown(each)), evidence, context) : []), () => null),
    attempt(async () => (!request ? [] : request === earlier?.request?.draft ? earlier.request.objections : checkRequest(request, facts, models)), () => null),
  ]);
  const checked = fresh && statements ? statements.map((statement) => [...known, ...fresh].find((each) => each.statement === statement)!) : null;
  const review: Review = { statements: checked, request: request && { draft: request, objections } };
  return { review, ...describe(review, isLastRound) };
}

export const failedStatements = ({ statements }: Review): CheckedStatement[] => (statements ?? []).filter(({ failed }) => failed !== null);

function describe(review: Review, isLastRound: boolean): StepReport {
  const checked = review.statements ?? [];
  const failed = failedStatements(review).length;
  const objections = review.request?.objections ?? [];
  const sentences = [
    checked.length > 0 ? `${checked.filter(isSupported).length} of ${plural(checked.length, 'statement')} clearly supported by their sources.` : '',
    failed > 0 ? `${plural(failed, 'statement')} ${isLastRound ? 'taken out' : 'sent back'}.` : '',
    review.request?.objections ? (objections.length === 0 ? 'The request to the broker is complete.' : `The request to the broker ${isLastRound ? 'was put in plain words' : 'goes back'}: ${objections[0]!.problem}`) : '',
  ];
  return {
    summary: sentences.filter(Boolean).join(' '),
    handoff: failed + objections.length === 0 || isLastRound ? 'The checked briefing' : 'Objections to correct',
    evidenceCount: new Set(checked.flatMap(({ statement }) => statement.cites)).size,
  };
}
