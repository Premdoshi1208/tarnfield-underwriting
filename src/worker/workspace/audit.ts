/** Reading the record: the seeded history, followed by everything that happened in this workspace. */
import type { AuditEventsResponse, DecisionRow } from '../../shared/api';
import type { AuditEvent, ChainVerification, Decision } from '../../shared/domain';
import type { WorkspaceContext } from './context';
import { matchesFilter, verifyChain, type EventFilter } from './events';
import { guideRecord, recordNamedBy } from './fingerprints';

export async function auditTrail(workspace: WorkspaceContext): Promise<AuditEvent[]> {
  const { chain } = await workspace.seeds.survey();
  return [...chain, ...workspace.events.live()];
}

export interface EventPage {
  limit: number;
  offset: number;
}

/** Matching events, newest first, with the state of the whole chain. */
export async function listEvents(workspace: WorkspaceContext, filter: EventFilter, { limit, offset }: EventPage): Promise<AuditEventsResponse> {
  const matching = (await auditTrail(workspace)).filter((event) => matchesFilter(event, filter)).toReversed();
  const { hash, length } = workspace.events.head();
  return { events: matching.slice(offset, offset + limit), total: matching.length, chain: { headHash: hash, length } };
}

/**
 * Checks the links between the events, and every decision, correction, analysis and guide version
 * stored here against the hash in its event. The second check also notices when the newest events are gone,
 * because nothing after them could show it.
 */
export async function verifyTrail(workspace: WorkspaceContext, trail?: AuditEvent[]): Promise<ChainVerification> {
  const events = trail ?? (await auditTrail(workspace));
  const chain = verifyChain(events, workspace.now());
  const logged = new Map(events.flatMap((event) => recordNamedBy(event) ?? []).map(({ key, hash }) => [key, hash]));
  const stored = [...workspace.submissions.fingerprints(), ...workspace.guides.published().map(guideRecord)];
  const wrong = stored.find(({ key, hash }) => logged.get(key) !== hash);
  const recordProblem = wrong ? `${wrong.title} ${logged.has(wrong.key) ? 'differs from its entry in the log' : 'has no entry in the log'}.` : null;
  return { ...chain, ok: chain.ok && recordProblem === null, recordsChecked: stored.length, recordProblem };
}

/** The same list without the evidence, for the audit page. */
export async function decisionRows(workspace: WorkspaceContext): Promise<DecisionRow[]> {
  const insured = new Map(workspace.submissions.list().map((submission) => [submission.id, submission.insured]));
  return (await allDecisions(workspace)).map(({ snapshot, conditions: _conditions, acknowledgedIssueIds: _acknowledged, ruleIdsCited: _rules, ...decision }) => ({
    ...decision, insured: insured.get(decision.submissionId) ?? '', analysisVersion: snapshot.analysisVersion, guideVersion: snapshot.guideVersion,
  }));
}

/** Every decision, newest first. */
export async function allDecisions(workspace: WorkspaceContext): Promise<Decision[]> {
  const { decisions } = await workspace.seeds.survey();
  return [...decisions, ...workspace.submissions.decisions()].sort((a, b) => b.at.localeCompare(a.at));
}
