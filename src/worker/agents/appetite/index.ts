/** Agent 4: which rules of the appetite guide apply, and who may decide. */
import type { GuideVersion } from '../../../shared/domain';
import { plural } from '../../../shared/format';
import { BUSINESS_CLASSES } from '../../../shared/guide';
import { ROLE_LABEL } from '../../../shared/people';
import { decidePolicyAction, evaluateRules } from '../../analysis';
import type { CaseDocument } from '../case/case-documents';
import type { CaseState } from '../case/case-state';
import { findIssues, settleRules } from '../case/find-issues';
import type { StepContext } from '../run/step-context';
import type { StepReport } from '../run/tracker';
import { classifyBusiness } from './classify-business';
import { judgeRules, unjudgedRules } from './judge-rules';
import { lookUpGuide } from './look-up-guide';

export async function runAppetite(state: CaseState, documents: CaseDocument[], guide: GuideVersion, context: StepContext): Promise<StepReport> {
  const { models, attempt, attemptExtra } = context;
  state.file = { ...state.file, businessClass: await attempt(() => classifyBusiness(state.file, documents, models), () => null) };
  // Some protections are only required of some classes, so the open items can only be complete now.
  state.issues = findIssues(state);

  const [retrieved, judged] = await Promise.all([
    attemptExtra(() => lookUpGuide(state.file, context), () => new Map<string, number>()),
    attempt(() => judgeRules(guide, state, documents, models), () => unjudgedRules(guide)),
  ]);
  const isExcludedClass = judged.some(({ ruleId, outcome }) => ruleId === 'AE-03' && outcome === 'triggered')
    && !judged.some(({ ruleId, outcome }) => ruleId === 'AE-01' && outcome === 'triggered');
  if (isExcludedClass && state.file.businessClass && state.file.businessClass.value !== 'other') {
    state.file = { ...state.file, businessClass: { ...state.file.businessClass, value: 'other', label: BUSINESS_CLASSES.other } };
    state.issues = findIssues(state);
  }
  const settledJudged = isExcludedClass
    ? judged.map((rule) => (rule.ruleId === 'AE-02' && rule.outcome === 'triggered' ? { ...rule, outcome: 'not_applicable' as const, explanation: 'The business is an excluded operation under AE-03.' } : rule))
    : judged;
  const findings = [...settleRules(evaluateRules(guide, state.file, state.issues), guide, state.unread), ...settledJudged];
  state.rules = guide.rules.flatMap(({ id }) => findings.filter(({ ruleId }) => ruleId === id)).map((finding) => {
    const retrievalScore = retrieved.get(finding.ruleId);
    return retrievalScore === undefined ? finding : { ...finding, retrievalScore };
  });
  // Rules that nobody checked are an open item themselves.
  state.issues = findIssues(state);

  const { businessClass, totals } = state.file;
  const { requiredAuthority } = decidePolicyAction(state.issues, state.rules, totals, guide);
  const applied = state.rules.filter(({ outcome, effect }) => outcome === 'triggered' && effect !== 'eligible');
  const open = state.rules.filter(({ outcome }) => outcome === 'undetermined');
  const list = (rules: typeof applied) => rules.map(({ ruleId }) => ruleId).join(', ');
  const mayNeedSenior = requiredAuthority === 'underwriter' && open.some(({ ruleId }) => guide.rules.some(({ id, authority }) => id === ruleId && authority === 'senior_underwriter'));
  return {
    summary: [
      businessClass ? `${businessClass.label}.` : 'The class of business could not be determined.',
      applied.length > 0 ? `${plural(applied.length, 'rule')} ${applied.length === 1 ? 'applies' : 'apply'}: ${list(applied)}.` : open.length > 0 ? 'No rule applies so far.' : 'No rule stands in the way.',
      open.length > 0 ? `Not settled: ${list(open)}.` : '',
      `Authority: ${ROLE_LABEL[requiredAuthority].toLowerCase()}${mayNeedSenior ? ', unless an open rule asks for a senior' : ''}.`,
    ].filter(Boolean).join(' '),
    handoff: `${plural(state.rules.length, 'rule')} checked, ${applied.length} of them apply`,
    evidenceCount: state.rules.reduce((count, { evidence }) => count + evidence.length, 0),
  };
}
