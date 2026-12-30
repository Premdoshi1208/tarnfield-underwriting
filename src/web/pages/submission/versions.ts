/** The versions of a file. A run that fails uses up its number, so the numbers can have gaps. */
import type { AgentRun, SubmissionDetail } from '../../../shared/domain';

/** The version that the given one replaced. Null for the first. */
export const versionBefore = ({ analysisVersions }: SubmissionDetail, version: number): number | null => analysisVersions.findLast((earlier) => earlier.version < version)?.version ?? null;

export const hasEarlierVersion = ({ analysisVersions }: SubmissionDetail): boolean => analysisVersions.length > 1;

/** The newest run, when it ended without a result and the version before it stays in force. */
export const failedRerun = ({ analysis }: SubmissionDetail, run: AgentRun | null): AgentRun | null =>
  (run?.status === 'failed' && analysis && run.analysisVersion > analysis.version ? run : null);
