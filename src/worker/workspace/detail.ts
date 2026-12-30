/** Assembles everything the submission screen shows, for the person looking at it. */
import type { Analysis, Message, Person, SubmissionDetail } from '../../shared/domain';
import { decisionAvailability, isDecided, type DecisionContext } from '../../shared/workflow';
import { decidePolicyAction } from '../analysis';
import type { WorkspaceContext } from './context';
import { policyIdempotencyKey, policySyncState } from './policy-client';
import type { SubmissionFile } from './submissions';
import { openIssues } from './summary';

type Staleness = SubmissionDetail['stale'];
const UP_TO_DATE: Staleness = { isStale: false, reason: null };

export function submissionDetail(workspace: WorkspaceContext, file: SubmissionFile, person: Person): SubmissionDetail {
  const analysis = file.latestAnalysis();
  const attempts = file.policyAttempts();
  const draft = workingDraft(file);
  const detail: SubmissionDetail = {
    summary: file.summary,
    messages: file.messages().filter((message) => message.status !== 'draft' || message === draft),
    documents: file.documents(),
    analysis,
    analysisVersions: file.analyses().map((version) => ({
      version: version.version,
      createdAt: version.createdAt,
      trigger: version.trigger,
      triggerDetail: version.triggerDetail,
      action: version.recommendation?.action ?? null,
      openIssues: openIssues(version).length,
    })),
    latestRun: workspace.runs.latest(file),
    corrections: file.corrections(),
    decisions: file.decisions(),
    tasks: file.tasks(),
    notes: file.notes(),
    policySync: policySyncState(attempts, null),
    stale: staleness(file, workspace.guides.current().version),
    replyAvailable: file.hasPreparedReply(),
    allowedDecisions: decisionAvailability(person, decisionContext(workspace, file)),
  };
  // The key depends on the content that would be sent now, so it is only worked out when something was sent before.
  if (attempts.length > 0) detail.policySync = policySyncState(attempts, policyIdempotencyKey(workspace.policy.client.buildPayload(detail)));
  return detail;
}

/** The request a person edited and has not sent yet. A newer analysis brings its own draft, which then takes its place. */
export function workingDraft(file: SubmissionFile): Message | null {
  const analysis = file.latestAnalysis();
  return file.messages().findLast((message) => message.status === 'draft' && (analysis === null || message.at >= analysis.createdAt)) ?? null;
}

/** Whether the analysis still describes the file. A decided file keeps the state it was decided on. */
export function staleness(file: SubmissionFile, currentGuide: string): Staleness {
  const analysis = file.latestAnalysis();
  if (!analysis || isDecided(file.summary.status)) return UP_TO_DATE;
  const stale = (reason: string): Staleness => ({ isStale: true, reason });
  if (analysis.guideVersion !== currentGuide) {
    return stale(`Version ${currentGuide} of the appetite guide replaced version ${analysis.guideVersion} after this analysis. Rerun it before deciding.`);
  }
  if (hasNewerInput(file, analysis)) return stale('Documents or corrections arrived after this analysis. Rerun it before deciding.');
  return UP_TO_DATE;
}

function hasNewerInput(file: SubmissionFile, analysis: Analysis): boolean {
  const read = new Set(analysis.documentIds);
  return (
    file.documents().some((document) => document.parseStatus === 'parsed' && document.receivedAt > analysis.createdAt && !read.has(document.id))
    || file.corrections().some((correction) => correction.at > analysis.createdAt)
    || Object.values(file.acceptances()).some((acceptance) => acceptance.at > analysis.createdAt)
  );
}

export function decisionContext(workspace: WorkspaceContext, file: SubmissionFile): DecisionContext {
  const analysis = file.latestAnalysis();
  const { isStale, reason } = staleness(file, workspace.guides.current().version);
  return {
    status: file.summary.status,
    tiv: analysis ? analysis.totals.tiv : file.summary.tiv,
    // Without a finished briefing there is no suggestion, but the rules that were checked still count.
    requiredAuthority: analysis && (analysis.recommendation?.requiredAuthority ?? decidePolicyAction(analysis.issues, analysis.rules, analysis.totals, workspace.guides.version(analysis.guideVersion)).requiredAuthority),
    isOutsideAppetite: analysis?.rules.some((rule) => rule.effect === 'decline' && rule.outcome === 'triggered') ?? false,
    hasAnalysis: analysis !== null && analysis.status !== 'failed',
    isStale,
    staleReason: reason,
  };
}
