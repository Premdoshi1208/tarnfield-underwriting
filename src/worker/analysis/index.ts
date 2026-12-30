/**
 * Deterministic insurance logic: arithmetic, thresholds, dates and matching.
 *
 * Everything here is a pure function of its arguments. There is no model, no
 * network and no clock, so the same case file always gives the same answer.
 */
export { addressSimilarity, normalizeAddress, SAME_ADDRESS } from './addresses';
export { classifyCause } from './causes';
export { diffAnalyses } from './changes';
export { deriveIsoClass, ISO_CLASS_LABEL } from './construction';
export type { IsoClass } from './construction';
export { findDuplicates } from './duplicates';
export type { DuplicateTarget, OtherSubmission, SubmissionProfile } from './duplicates';
export type { DocumentText } from './evidence';
export { computeTotals, locationName, locationValue } from './exposure';
export type { TotalsInput } from './exposure';
export { detectIssues } from './issues';
export type { IssueContext } from './issues/issue';
export type { LookbackDates } from './loss-coverage';
export { claimIncurred, claimNumberKey, computeLossStats, uniqueClaims } from './losses';
export { isSameInsuredName, nameSimilarity, normalizeInsuredName, searchWords } from './names';
export { stateCode } from './places';
export { decidePolicyAction } from './policy-action';
export type { PolicyAction } from './policy-action';
export { matchPolicyRecords } from './policy-records';
export { parseAlarm, parseSprinklers, SPRINKLER_LABEL } from './protection';
export type { SprinklerStatus } from './protection';
export { evaluateRules } from './rules';
