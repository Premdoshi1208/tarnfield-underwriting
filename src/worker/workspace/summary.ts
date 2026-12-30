/** What an inbox row takes from the newest analysis. */
import type { Analysis, FactKey, Issue, IssueCounts, SubmissionStatus, SubmissionSummary } from '../../shared/domain';
import { stateCode } from '../analysis';

export const openIssues = (analysis: Analysis | null): Issue[] => analysis?.issues.filter((issue) => issue.status === 'open') ?? [];

export const NO_ISSUES: IssueCounts = { missing: 0, conflict: 0, uncertain: 0, attention: 0, blocking: 0, open: 0 };

function countIssues(open: Issue[]): IssueCounts {
  const counts = { ...NO_ISSUES, open: open.length };
  for (const issue of open) {
    counts[issue.kind] += 1;
    if (issue.severity === 'blocking') counts.blocking += 1;
  }
  return counts;
}

/** Fields the documents did not state are left out, so what the inbox already shows is never replaced by nothing. */
export function summaryFields(analysis: Analysis): Partial<SubmissionSummary> {
  const { totals, recommendation } = analysis;
  const text = (key: FactKey) => {
    const value = analysis.facts.find((fact) => fact.key === key)?.value;
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  };
  const insured = text('named_insured');
  const headquarters = cityAndState(text('mailing_address'));
  const coverageLines = text('coverage_lines')?.split(/\s*[,;|\n•]\s*/).map((line) => line.replace(/^and\s+/i, '')).filter(Boolean);
  const effectiveDate = text('effective_date');
  const open = openIssues(analysis);
  return {
    ...(insured ? { insured } : {}),
    ...(analysis.businessClass ? { industry: analysis.businessClass.label } : {}),
    ...(headquarters ? { headquarters } : {}),
    ...(coverageLines?.length ? { coverageLines } : {}),
    ...(effectiveDate ? { effectiveDate } : {}),
    tiv: totals.tiv,
    locationCount: totals.locationCount || null,
    states: totals.states,
    issues: countIssues(open),
    issueCodes: [...new Set(open.map((issue) => issue.code))],
    suggestion: recommendation?.action ?? null,
    requiredAuthority: recommendation?.requiredAuthority ?? null,
    duplicateIds: analysis.duplicates.map((duplicate) => duplicate.submissionId),
    analysisVersion: analysis.version,
    guideVersion: analysis.guideVersion,
  };
}

/** Where preparation leaves a submission, before anything that is still pending with a person or the broker is considered. */
export function preparedStatus(analysis: Analysis): SubmissionStatus {
  if (!analysis.recommendation) return 'failed';
  return analysis.recommendation.action === 'request_information' ? 'needs_info' : 'ready';
}

/** "1140 Foundry Road, Dayton, OH 45404" gives "Dayton, OH". */
function cityAndState(address: string | null): string | null {
  const match = /([^,\d][^,]*), ?([A-Za-z][A-Za-z .]*?) ?(?:\d{5}(?:-\d{4})?)?$/.exec((address ?? '').replace(/\s+/g, ' '));
  const state = stateCode(match?.[2]);
  return match && state ? `${match[1]!.trim()}, ${state}` : null;
}
