/** What the audit trail says about a run. One event per agent step, never one per tool call. */
import type { AgentId, AgentRun, AgentStep, Analysis, DocClassification, DocumentRecord, Person } from '../../shared/domain';
import { formatCompactMoney, formatDuration, plural } from '../../shared/format';
import { personById } from '../../shared/people';
import { ACTION_LABEL } from '../../shared/workflow';
import { hashOf } from './canonical';
import { humanActor, SYSTEM_ACTOR, type Actor, type EventDraft } from './events';
import { openIssues } from './summary';

export type SubmissionEvent = Omit<EventDraft, 'submissionId' | 'insured'>;

export const AGENT_NAME: Record<AgentId, string> = {
  intake: 'Intake agent',
  extraction: 'Extraction agent',
  reconciliation: 'Reconciliation agent',
  appetite: 'Appetite agent',
  briefing: 'Briefing agent',
  broker: 'Broker follow-up agent',
  verification: 'Verification agent',
};

const agentActor = (agent: AgentId): Actor => ({ kind: 'agent', id: agent, name: AGENT_NAME[agent], role: null });
const starter = (run: AgentRun): Actor => {
  const person: Person | null = personById(run.startedBy);
  return person ? humanActor(person) : SYSTEM_ACTOR;
};

export function runStarted(run: AgentRun, attempt: number): SubmissionEvent {
  const again = attempt > 1 ? ' again' : '';
  return {
    type: 'run.started',
    actor: starter(run),
    summary: `Preparation of version ${run.analysisVersion} started${again}. ${run.triggerDetail}`,
    data: { runId: run.id, analysisVersion: run.analysisVersion, trigger: run.trigger, mode: run.mode, attempt },
  };
}

export function runRequeued(run: AgentRun, attempts: number, why: string): SubmissionEvent {
  return {
    type: 'run.requeued',
    actor: SYSTEM_ACTOR,
    summary: `Preparation of version ${run.analysisVersion} stopped${why}. It will be tried again, reusing the work that was finished.`,
    data: { runId: run.id, attempts },
  };
}

export function stepFinished(run: AgentRun, step: AgentStep): SubmissionEvent {
  const failed = step.status === 'failed';
  return {
    type: 'run.step_completed',
    actor: agentActor(step.agent),
    summary: failed ? `${AGENT_NAME[step.agent]} could not finish. ${step.error ?? step.summary}` : step.summary || `${AGENT_NAME[step.agent]} finished.`,
    data: {
      runId: run.id,
      step: step.id,
      status: step.status,
      durationMs: step.durationMs,
      evidence: step.evidenceCount,
      tools: [...new Set(step.toolCalls.map((call) => call.tool))],
      models: [...new Set(step.modelCalls.map((call) => call.model))],
      modelCalls: step.modelCalls.length,
      reusedCalls: step.modelCalls.filter((call) => call.mode === 'cached').length,
    },
  };
}

export interface FinishedRun {
  run: AgentRun;
  analysis: Analysis;
  previous: Analysis | null;
  documents: DocumentRecord[];
  /** Classifications that are new or different in this version, by document id. */
  classified: Record<string, DocClassification>;
}

export function runFinished({ run, analysis, previous, documents, classified }: FinishedRun): SubmissionEvent[] {
  const events: SubmissionEvent[] = [];
  const add = (event: SubmissionEvent | false) => {
    if (event) events.push(event);
  };
  const open = openIssues(analysis);
  const newDuplicates = analysis.duplicates.filter((d) => !previous?.duplicates.some((known) => known.submissionId === d.submissionId));
  const labels = documents.flatMap((d) => (classified[d.id] ? [{ id: d.id, filename: d.filename, docClass: classified[d.id]!.docClass, probability: classified[d.id]!.probability }] : []));

  add(labels.length > 0 && {
    type: 'document.classified', actor: agentActor('intake'), summary: `${plural(labels.length, 'document')} classified.`, data: { runId: run.id, documents: labels },
  });
  add(analysis.policyMatches.length > 0 && {
    type: 'policy.lookup', actor: agentActor('reconciliation'), summary: `${plural(analysis.policyMatches.length, 'existing record')} found in the policy system.`,
    data: { runId: run.id, records: analysis.policyMatches.map((match) => match.recordId) },
  });
  add(newDuplicates.length > 0 && {
    type: 'submission.duplicate_flagged', actor: agentActor('reconciliation'), summary: `Looks like the same risk as ${newDuplicates.map((d) => `${d.submissionId} from ${d.broker}`).join(' and ')}.`,
    data: { candidates: newDuplicates.map(({ submissionId, broker, score, reasons }) => ({ submissionId, broker, score, reasons })) },
  });
  add(analysis.brokerDraft !== null && {
    type: 'broker.draft_generated', actor: agentActor('broker'), summary: `Request to the broker drafted for ${plural(analysis.brokerDraft.issueIds.length, 'open item')}. A person has to approve it.`,
    data: { analysisVersion: analysis.version, issueIds: analysis.brokerDraft.issueIds, model: analysis.brokerDraft.model },
  });
  const suggestion = analysis.recommendation ? `Suggestion: ${ACTION_LABEL[analysis.recommendation.action].toLowerCase()}.` : 'No suggestion could be made.';
  add({
    type: 'analysis.recorded', actor: SYSTEM_ACTOR,
    summary: `Version ${analysis.version} recorded: insured value ${analysis.totals.tiv === null ? 'unknown' : formatCompactMoney(analysis.totals.tiv)}, ${plural(open.length, 'open item')}. ${suggestion}`,
    data: { analysisVersion: analysis.version, guideVersion: analysis.guideVersion, status: analysis.status, hash: hashOf(analysis), openIssues: open.map((issue) => issue.id) },
  });
  const { modelCalls, cachedCalls } = run.totals;
  add({
    type: 'run.completed', actor: SYSTEM_ACTOR,
    summary: `Preparation of version ${run.analysisVersion} finished${run.durationMs === null ? '' : ` in ${formatDuration(run.durationMs)}`}${run.status === 'partial' ? ', with parts missing' : ''}.`,
    data: { runId: run.id, status: run.status, durationMs: run.durationMs, modelCalls, reusedCalls: cachedCalls, toolCalls: run.totals.toolCalls, neurons: run.totals.neurons },
  });
  return events;
}

export function runFailed(run: AgentRun, attempts: number): SubmissionEvent {
  return {
    type: 'run.failed',
    actor: SYSTEM_ACTOR,
    summary: `Preparation of version ${run.analysisVersion} stopped after ${plural(attempts, 'attempt')}. The documents and earlier versions are unchanged.`,
    data: { runId: run.id, attempts, error: run.error ?? null },
  };
}
