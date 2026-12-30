/** Runs every detector over a case file and returns one ordered list of issues. */
import type { Issue, IssueSeverity } from '../../../shared/domain';
import type { CaseFile } from '../../contracts';
import { lossDates, reviewLosses } from '../case-review';
import { numberParam, ruleWithCheck } from '../guide-params';
import { LOOKBACK_YEARS, lossCoverage } from '../loss-coverage';
import { attentionDetectors } from './attention';
import { confidenceDetectors } from './confidence';
import { documentDetectors } from './documents';
import { identityDetectors } from './identity';
import type { Detector, Inspection, IssueContext } from './issue';
import { locationDetectors } from './locations';
import { lossDetectors } from './losses';
import { operationsDetectors } from './operations';
import { valueDetectors } from './values';

const DETECTORS: Detector[] = [
  ...documentDetectors, ...identityDetectors, ...valueDetectors, ...locationDetectors, ...operationsDetectors, ...lossDetectors, ...attentionDetectors, ...confidenceDetectors,
];

const SEVERITY_ORDER: Record<IssueSeverity, number> = { blocking: 0, material: 1, minor: 2 };

/** Two claims from different carriers can share a number. Acceptance is stored by id, so ids must not repeat. */
function withUniqueIds(issues: Issue[]): Issue[] {
  const seen = new Map<string, number>();
  return issues.map((issue) => {
    const count = (seen.get(issue.id) ?? 0) + 1;
    seen.set(issue.id, count);
    return count === 1 ? issue : { ...issue, id: `${issue.id}-${count}` };
  });
}

/**
 * Everything that stands between this file and a confident review, most severe first.
 * An issue a person has accepted is returned with status "accepted". One that evidence
 * on file already answers is returned with status "resolved", so the answer stays visible.
 */
export function detectIssues(file: CaseFile, context: IssueContext): Issue[] {
  const years = numberParam(ruleWithCheck(context.guide, 'loss_years_below'), 'years') ?? LOOKBACK_YEARS;
  const inspection: Inspection = { file, context, losses: reviewLosses(file), coverage: lossCoverage(file.losses.periods, lossDates(file), years) };
  return withUniqueIds(DETECTORS.flatMap((detect) => detect(inspection)))
    .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])
    .map((issue) => {
      const resolution = Object.hasOwn(context.accepted, issue.id) ? context.accepted[issue.id] : undefined;
      return issue.status === 'open' && resolution ? { ...issue, status: 'accepted', resolution } : issue;
    });
}
