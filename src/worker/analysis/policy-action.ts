/** The suggested next step, decided by fixed policy from the open issues and the guide findings. A person always decides. */
import type { ExposureTotals, GuideVersion, Issue, Role, RuleFinding, SuggestedAction } from '../../shared/domain';
import { formatMoney, plural } from '../../shared/format';
import { GUIDE_VERSIONS } from '../../shared/guide';
import { joinNames } from './text';

export interface PolicyAction {
  action: SuggestedAction;
  requiredAuthority: Role;
  /** Why this action was chosen, one sentence each. */
  reasons: string[];
  /** What a person does next, one sentence each. */
  nextSteps: string[];
}

/** Findings do not carry an authority. Published edits change thresholds and wording, never who may decide, so the shipped rules answer for any version. */
const SHIPPED_RULES = GUIDE_VERSIONS.flatMap((version) => version.rules);

function authorityFor(finding: RuleFinding, guide: Pick<GuideVersion, 'rules'> | undefined): Role {
  const rule = guide?.rules.find(({ id }) => id === finding.ruleId) ?? SHIPPED_RULES.find(({ id }) => id === finding.ruleId);
  if (rule) return rule.authority ?? 'underwriter';
  return finding.effect === 'refer' ? 'senior_underwriter' : 'underwriter';
}

const ids = (findings: RuleFinding[]): string => joinNames(findings.map((finding) => finding.ruleId));
const sentence = (text: string): string => (/[.!?]$/.test(text) ? text : `${text}.`);
const cite = (finding: RuleFinding): string => `${finding.ruleId} ${finding.title}: ${sentence(finding.explanation)}`;
const isDuplicate = (issue: Issue): boolean => issue.code === 'duplicate_submission';

const TITLES_SHOWN = 3;

function listTitles(issues: Issue[]): string {
  const more = issues.length - TITLES_SHOWN;
  return `${issues.slice(0, TITLES_SHOWN).map((issue) => issue.title).join('; ')}${more > 0 ? `; and ${more} more` : ''}.`;
}

/**
 * In order: an open blocking conflict or blocking duplicate, a triggered decline rule, any other
 * open blocking issue, a triggered refer rule, and otherwise quote review. Condition rules never
 * change the action. Accepted and resolved issues no longer count.
 *
 * Pass the guide that produced the findings when it contains rules that were never shipped.
 */
export function decidePolicyAction(issues: Issue[], rules: RuleFinding[], totals: ExposureTotals, guide?: Pick<GuideVersion, 'rules'>): PolicyAction {
  const open = issues.filter((issue) => issue.status === 'open');
  const blocking = open.filter((issue) => issue.severity === 'blocking');
  const stopsWork = blocking.filter((issue) => issue.kind === 'conflict' || isDuplicate(issue));
  const triggered = rules.filter((finding) => finding.outcome === 'triggered');
  const declines = triggered.filter((finding) => finding.effect === 'decline');
  const referrals = triggered.filter((finding) => finding.effect === 'refer');
  const senior = triggered.filter((finding) => authorityFor(finding, guide) === 'senior_underwriter');

  const requiredAuthority: Role = senior.length > 0 ? 'senior_underwriter' : 'underwriter';
  const action: SuggestedAction = stopsWork.length > 0 ? 'request_information'
    : declines.length > 0 ? 'consider_decline'
      : blocking.length > 0 ? 'request_information'
        : referrals.length > 0 ? 'consider_referral' : 'quote_review';

  const askable = open.filter((issue) => issue.brokerAsk !== null);
  const reasons: string[] = [];
  const nextSteps: string[] = [];
  switch (action) {
    case 'request_information': {
      reasons.push(...[...stopsWork, ...blocking.filter((issue) => !stopsWork.includes(issue))].map((issue) => sentence(issue.title)));
      const internal = blocking.filter((issue) => issue.brokerAsk === null);
      if (askable.length > 0) nextSteps.push(`Review and approve the request to the broker. It covers ${plural(askable.length, 'open item')}.`);
      if (internal.length > 0) nextSteps.push(`Settle without the broker: ${listTitles(internal)}`);
      if (declines.length > 0) nextSteps.push(`Once the open items are settled, review ${ids(declines)} for a possible decline.`);
      if (senior.length > 0) nextSteps.push(`A senior underwriter decides this file, because ${ids(senior)} already ${senior.length === 1 ? 'applies' : 'apply'}.`);
      break;
    }
    case 'consider_decline':
      reasons.push(...declines.map(cite));
      nextSteps.push(`${requiredAuthority === 'senior_underwriter' ? 'A senior underwriter' : 'An underwriter'} reads the evidence for ${ids(declines)} and decides whether to decline.`);
      if (blocking.length > 0) nextSteps.push(`If the file goes ahead, these items still block it: ${listTitles(blocking)}`);
      break;
    case 'consider_referral':
      reasons.push(...referrals.map(cite));
      nextSteps.push(`Refer the file to a senior underwriter, citing ${ids(referrals)}.`);
      break;
    case 'quote_review':
      reasons.push('No blocking item is open and no triggered rule calls for a referral or a decline.');
      if (totals.tiv !== null) reasons.push(`The total insured value is ${formatMoney(totals.tiv)} across ${plural(totals.locationCount, 'location')}.`);
      nextSteps.push('An underwriter reviews the file and decides whether to quote.');
  }

  const conditions = triggered.filter((finding) => finding.effect === 'condition');
  if (conditions.length > 0 && action !== 'consider_decline') nextSteps.push(`Any quote must meet the ${conditions.length === 1 ? 'condition' : 'conditions'} in ${ids(conditions)}.`);

  const other = open.filter((issue) => issue.severity === 'material' && (action !== 'request_information' || issue.brokerAsk === null));
  if (other.length > 0) nextSteps.push(`Review ${other.length === 1 ? 'one open item that does' : `${other.length} open items that do`} not block the file: ${listTitles(other)}`);

  const unconfirmed = rules.filter((finding) => finding.outcome === 'undetermined' && (finding.effect === 'refer' || finding.effect === 'decline'));
  if (unconfirmed.length > 0) nextSteps.push(`Check ${ids(unconfirmed)} before a decision. The file does not settle ${unconfirmed.length === 1 ? 'it' : 'them'} yet.`);
  if (totals.tiv === null) nextSteps.push('Establish the total insured value. Authority cannot be confirmed without it.');
  return { action, requiredAuthority, reasons, nextSteps };
}
