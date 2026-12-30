/** The suggested next step. Fixed policy decides on it. The language model only words the reason, and only when it came to the same step. */
import type { CitedStatement, CiteId, GuideVersion, Issue, Recommendation, RuleFinding, SuggestedAction } from '../../../shared/domain';
import { plural } from '../../../shared/format';
import type { PolicyAction } from '../../analysis';
import { decidePolicyAction } from '../../analysis';
import { joinNames } from '../../analysis/text';
import type { CaseState } from '../case/case-state';

export function policyFor({ issues, rules, file }: CaseState, guide: GuideVersion): PolicyAction {
  return decidePolicyAction(issues, rules, file.totals, guide);
}

export function recommend(state: CaseState, policy: PolicyAction, proposedAction: SuggestedAction | null, reason: string | null): Recommendation {
  const { action, requiredAuthority, reasons, nextSteps } = policy;
  const modelAgreed = proposedAction === action;
  return {
    action, requiredAuthority, nextSteps, modelAgreed, policyAction: action, modelAction: proposedAction,
    summary: modelAgreed && reason ? reason : plainSummary(state, action),
    rationale: reasons.map((text, index): CitedStatement => ({ id: `rationale-${index + 1}`, text, cites: citesFor(text, action, state), verification: 'supported' })),
  };
}

const blocking = (issues: Issue[]) => issues.filter(({ status, severity }) => status === 'open' && severity === 'blocking');
const triggered = (rules: RuleFinding[], effect: RuleFinding['effect']) => rules.filter((rule) => rule.outcome === 'triggered' && rule.effect === effect);

function plainSummary({ issues, rules }: CaseState, action: SuggestedAction): string {
  const names = (findings: RuleFinding[]) => joinNames(findings.map(({ ruleId, title }) => `${ruleId} ${title}`));
  const [declines, referrals] = [triggered(rules, 'decline'), triggered(rules, 'refer')];
  switch (action) {
    case 'request_information': return `${plural(blocking(issues).length, 'open item has', 'open items have')} to be settled before the file can be reviewed.`;
    case 'consider_decline': return `${names(declines)} ${declines.length === 1 ? 'applies' : 'apply'}, which is outside appetite.`;
    case 'consider_referral': return `A senior underwriter decides this file, because ${names(referrals)} ${referrals.length === 1 ? 'applies' : 'apply'}.`;
    case 'quote_review': return 'Nothing blocks this file and no rule calls for a referral.';
  }
}

/** The policy gives its reasons as sentences. Each one starts with the rule or is the title of the issue that it is about. */
function citesFor(reason: string, action: SuggestedAction, { issues, rules }: CaseState): CiteId[] {
  const issue = blocking(issues).find(({ title }) => reason.startsWith(title));
  if (issue) return [`I:${issue.id}`];
  const rule = rules.find(({ ruleId }) => reason.startsWith(`${ruleId} `));
  if (rule) return [`R:${rule.ruleId}`];
  if (reason.startsWith('The total insured value')) return ['T:tiv'];
  const cleared = rules.filter(({ effect, outcome, section }) => effect === 'refer' && outcome === 'satisfied' && section === 'property');
  return action === 'quote_review' ? cleared.slice(0, 1).map(({ ruleId }) => `R:${ruleId}`) : [];
}
