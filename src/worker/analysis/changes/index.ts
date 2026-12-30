/** Compares two versions of an analysis for the "What changed?" view. */
import type { Analysis, ChangeSet, DocumentRecord, FactCorrection, RuleFinding } from '../../../shared/domain';
import { decidePolicyAction } from '../policy-action';
import { changeContext } from './change-source';
import { headline } from './headline';
import { issueChanges } from './issue-changes';
import { valueChanges } from './value-changes';

const triggeredIds = (rules: RuleFinding[]): Set<string> => new Set(rules.filter((finding) => finding.outcome === 'triggered').map((finding) => finding.ruleId));

const transition = <T>(previous: T | null, updated: T | null) => ({ previous, updated, changed: previous !== updated });

/** `corrections` may hold the whole history. Only those made between the two versions are used. */
export function diffAnalyses(previous: Analysis, next: Analysis, { documents, corrections }: { documents: DocumentRecord[]; corrections: FactCorrection[] }): ChangeSet {
  const context = changeContext(previous, next, documents, corrections);
  const values = valueChanges(previous, next, context);
  const issues = issueChanges(previous, next, context);

  const [before, after] = [triggeredIds(previous.rules), triggeredIds(next.rules)];
  const rulesTriggered = next.rules.filter((finding) => after.has(finding.ruleId) && !before.has(finding.ruleId));
  // The later finding says why the rule no longer applies. A rule that left the guide has only the earlier one.
  const rulesCleared = previous.rules
    .filter((finding) => before.has(finding.ruleId) && !after.has(finding.ruleId))
    .map((finding) => next.rules.find((candidate) => candidate.ruleId === finding.ruleId) ?? finding);

  return {
    submissionId: next.submissionId,
    fromVersion: previous.version,
    toVersion: next.version,
    trigger: next.trigger,
    triggerDetail: next.triggerDetail,
    at: next.createdAt,
    headline: headline({ previous, next, context, issues, valuesChanged: values.length, rulesChanged: rulesTriggered.length + rulesCleared.length }),
    isIncomplete: next.status !== 'complete',
    newDocuments: context.arrived.map((document) => ({ docId: document.id, filename: document.filename, docClass: document.classification?.docClass ?? null })),
    values,
    issuesResolved: issues.resolved,
    issuesOpened: issues.opened,
    issuesRemaining: issues.remaining,
    rulesTriggered,
    rulesCleared,
    action: transition(previous.recommendation?.action ?? null, next.recommendation?.action ?? null),
    authority: transition(previous.recommendation?.requiredAuthority ?? null, next.recommendation?.requiredAuthority ?? null),
    remainingHumanActions: decidePolicyAction(next.issues, next.rules, next.totals).nextSteps,
  };
}
