/** Turns the last review into the finished briefing and a report on every check. */
import type { Briefing, BrokerDraft, CitedStatement, Recommendation, SuggestedAction, VerificationCheck, VerificationReport } from '../../../shared/domain';
import { formatCompactMoney, plural } from '../../../shared/format';
import { ACTION_LABEL } from '../../../shared/workflow';
import type { Section } from '../briefing/draft';
import type { CaseState } from '../case/case-state';
import type { EvidenceItem } from '../case/evidence';
import type { RequestObjection } from './check-request';
import type { CheckedStatement } from './check-statements';
import { isSupported } from './check-statements';

/** Everything that did not pass at some point. */
export interface History {
  rounds: number;
  statements: CheckedStatement[];
  request: RequestObjection[];
}

/** With fewer sentences than this, a briefing says too little to be shown. */
const LEAST_STATEMENTS = 3;

export function finishBriefing(kept: CheckedStatement[], { file }: CaseState): Briefing | null {
  const section = (part: Section): CitedStatement[] => kept.filter(({ statement }) => statement.part === part).map(toCited);
  const briefing = { overview: section('overview'), exposure: section('exposure'), claims: section('claims'), positives: section('positives'), concerns: section('concerns') };
  if (Object.values(briefing).flat().length < LEAST_STATEMENTS) return null;
  const headline = kept.find(({ statement }) => statement.part === 'headline')?.statement.text;
  const plainHeadline = [file.businessClass?.label, file.totals.tiv === null ? null : `${formatCompactMoney(file.totals.tiv)} in insured values`].filter(Boolean).join(', ');
  return { headline: headline ?? (plainHeadline || 'Submission for review'), ...briefing };
}

function toCited(checked: CheckedStatement): CitedStatement {
  const { statement: { id, text, cites }, probability } = checked;
  return { id, text, cites, verification: isSupported(checked) ? 'supported' : 'weak', ...(probability === null ? {} : { supportProbability: probability }) };
}

interface Results {
  kept: CheckedStatement[];
  removed: CheckedStatement[];
  history: History;
  evidence: EvidenceItem[];
  recommendation: Recommendation;
  draft: BrokerDraft | null;
}

export function reportOn({ kept, removed, history, evidence, recommendation, draft }: Results): VerificationReport {
  const cited = new Set(kept.flatMap(({ statement }) => statement.cites));
  const quotes = evidence.filter(({ id }) => cited.has(id)).reduce((count, { refs }) => count + refs.length, 0);
  const supported = kept.filter(isSupported).length;
  const objectedTo = (kind: CheckedStatement['failed']) => history.statements.filter(({ failed }) => failed === kind).length;
  const corrected = (count: number) => (count > 0 ? ` ${plural(count, 'sentence')} did not pass at first and ${count === 1 ? 'was' : 'were'} rewritten or taken out.` : '');
  const checks: VerificationCheck[] = [
    { id: 'citations', label: 'Every source exists', status: objectedTo('citations') > 0 ? 'repaired' : 'pass', detail: `${plural(cited.size, 'source')} cited, ${plural(quotes, 'quote')} found again in the documents.${corrected(objectedTo('citations'))}` },
    { id: 'figures', label: 'Figures and dates match their source', status: objectedTo('figures') > 0 ? 'repaired' : 'pass', detail: `Every amount, date and count was compared with the cited source.${corrected(objectedTo('figures'))}` },
    { id: 'support', label: 'The sources support the statements', status: objectedTo('support') > 0 ? 'repaired' : supported < kept.length ? 'warning' : 'pass', detail: `${supported} of ${plural(kept.length, 'statement')} clearly supported.${supported < kept.length ? ' The others are marked.' : ''}${corrected(objectedTo('support'))}` },
    actionCheck(recommendation),
    ...(draft ? [requestCheck(draft)] : []),
  ];
  return {
    status: checks.some(({ status }) => status === 'repaired') ? 'passed_with_repairs' : 'passed',
    statementsChecked: kept.length + removed.length,
    statementsSupported: supported,
    statementsRemoved: removed.map(({ statement: { text }, problems }) => ({ text, reason: problems.join(' ') })),
    repairRounds: history.rounds,
    checks,
  };
}

function actionCheck({ modelAgreed, modelAction, action }: Recommendation): VerificationCheck {
  const label = 'The suggested step follows the policy';
  const step = (name: SuggestedAction) => `"${ACTION_LABEL[name].toLowerCase()}"`;
  if (modelAgreed) return { id: 'action', label, status: 'pass', detail: `The language model and the policy both came to ${step(action)}.` };
  return { id: 'action', label, status: 'repaired', detail: `${modelAction ? `The language model proposed ${step(modelAction)}.` : 'The language model proposed nothing.'} The policy requires ${step(action)}, so that is shown.` };
}

const requestCheck = ({ issueIds, verification: { status, notes } }: BrokerDraft): VerificationCheck => ({
  id: 'broker_request', label: 'The request to the broker is complete and reveals nothing internal', status: status === 'repaired' ? 'repaired' : 'pass',
  detail: [`${plural(issueIds.length, 'open item')} asked.`, ...notes].join(' '),
});
