/**
 * Decisions, the only outcomes in the product.
 *
 * A decision is always made by a named person through this file. The agents have
 * no way to reach it. Everything the interface explains is enforced again here,
 * and an attempt that is turned down leaves a trace in the audit trail.
 */
import type { DecisionRequest, DecisionResponse } from '../../shared/api';
import type {
  Analysis, Decision, DecisionType, DocumentRecord, EvidenceSnapshot, FactKey, GuideVersion, Issue, Person, RuleEffect, SourceRef, TaskType,
} from '../../shared/domain';
import { addBusinessDays, formatMoney, plural } from '../../shared/format';
import {
  ACTION_LABEL, can, canTransition, decisionBlockedReason, DECISION_LABEL, DECISION_PAST, DECISION_STATUS, FINAL_DECISIONS, isDecided, isOverride, MIN_REASON_LENGTH,
  type DecisionContext,
} from '../../shared/workflow';
import { hashOf } from './canonical';
import type { WorkspaceContext } from './context';
import { decisionContext } from './detail';
import { ApiError, type ApiErrorCode } from './errors';
import { humanActor } from './events';
import { newId } from './ids';
import type { SubmissionEditor, SubmissionFile } from './submissions';
import { openIssues } from './summary';
import { closeTasks, openTask } from './tasks';

const REFERRAL_AUTHORITY = 'margaret.liang';
const TASK_DUE_BUSINESS_DAYS = 1;
const EVERY_TASK: readonly TaskType[] = ['referral', 'prepare', 'broker_followup', 'returned', 'review'];

type Outcome = Pick<DecisionResponse, 'decision' | 'replayed'>;

export async function decide(workspace: WorkspaceContext, person: Person, id: string, request: DecisionRequest, idempotencyKey: string): Promise<Outcome> {
  const requestHash = hashOf({ submissionId: id, personId: person.id, ...request });
  const result = await workspace.submissions.edit(id, humanActor(person), (file): Outcome | ApiError => {
    const earlier = recordedUnder(workspace, idempotencyKey);
    if (earlier?.requestHash === requestHash) return { decision: earlier.decision, replayed: true };
    const refusal = earlier
      ? new ApiError('conflict', 'This confirmation was already used for a different decision. Reload the page and confirm again.')
      : refusalFor(workspace, file, person, request);
    if (refusal) {
      file.record({
        type: 'decision.blocked',
        summary: `${person.name} could not record "${DECISION_LABEL[request.type].toLowerCase()}". ${refusal.message}`,
        data: { type: request.type, code: refusal.code, analysisVersion: request.analysisVersion, submissionVersion: request.submissionVersion },
      });
      // Returned, not thrown: throwing would roll back the event that was just written.
      return refusal;
    }
    return { decision: record(workspace, file, person, request, { idempotencyKey, requestHash }), replayed: false };
  });
  if (result instanceof ApiError) throw result;
  return result;
}

function recordedUnder(workspace: WorkspaceContext, idempotencyKey: string): { decision: Decision; requestHash: string } | null {
  const [row] = workspace.sql.query<{ body: string; request_hash: string }>('SELECT body, request_hash FROM decisions WHERE idempotency_key = ?', idempotencyKey);
  return row ? { decision: JSON.parse(row.body) as Decision, requestHash: row.request_hash } : null;
}

// ---------------------------------------------------------------------------
// Guards
// ---------------------------------------------------------------------------

function refusalFor(workspace: WorkspaceContext, file: SubmissionFile, person: Person, request: DecisionRequest): ApiError | null {
  const context = decisionContext(workspace, file);
  const blocked = decisionBlockedReason(request.type, person, context);
  if (blocked) return new ApiError(blockedCode(request.type, person, context), blocked);

  const { summary } = file;
  if (request.submissionVersion !== summary.version) {
    return new ApiError('conflict', `${summary.id} changed while you were reviewing it. Reload the page, check what is new and decide again.`);
  }
  const analysis = file.latestAnalysis();
  if (analysis && request.analysisVersion !== analysis.version) {
    return new ApiError('stale_analysis', `Version ${analysis.version} has replaced version ${request.analysisVersion}, which you were looking at. Read it before deciding.`);
  }
  if (request.reason.length < MIN_REASON_LENGTH) {
    const tooShort = `Give a reason of at least ${MIN_REASON_LENGTH} characters.`;
    return new ApiError('invalid_request', tooShort, { reason: tooShort });
  }
  const unseen = isFinal(request.type) ? mustAcknowledge(analysis).filter((issue) => !request.acknowledgedIssueIds.includes(issue.id)) : [];
  if (unseen.length > 0) {
    const titles = unseen.map((issue) => `"${issue.title}"`).join(', ');
    return new ApiError('invalid_request', `Confirm that you have considered ${plural(unseen.length, 'open item')}: ${titles}.`, { acknowledgedIssueIds: 'Confirm that you have considered each open item.' });
  }
  const suggestion = analysis?.recommendation?.action ?? null;
  if (isOverride(request.type, suggestion, person.role) && (request.overrideReason ?? '').trim().length < MIN_REASON_LENGTH) {
    return new ApiError(
      'override_required',
      `The suggestion was "${ACTION_LABEL[suggestion!].toLowerCase()}". Explain why you decided differently, in at least ${MIN_REASON_LENGTH} characters.`,
      { overrideReason: `Explain why you are departing from the suggestion, in at least ${MIN_REASON_LENGTH} characters.` },
    );
  }
  if (!request.confirmed) return new ApiError('invalid_request', 'Confirm the decision before it is recorded.', { confirmed: 'Confirm the decision before it is recorded.' });
  return null;
}

/** `decisionBlockedReason` gives the sentence. This tells the interface what kind of obstacle it describes. */
function blockedCode(type: DecisionType, person: Person, context: DecisionContext): ApiErrorCode {
  if (!can(person.role, `decision.${type}`)) return 'forbidden';
  if (isDecided(context.status) || !canTransition(context.status, DECISION_STATUS[type])) return 'invalid_transition';
  if (context.status === 'referred' && person.role !== 'senior_underwriter') return 'forbidden';
  if (isFinal(type) && context.isStale) return 'stale_analysis';
  if (isFinal(type) && !context.hasAnalysis) return 'invalid_transition';
  return 'authority_exceeded';
}

const isFinal = (type: DecisionType) => FINAL_DECISIONS.includes(type);
const mustAcknowledge = (analysis: Analysis | null): Issue[] => openIssues(analysis).filter((issue) => issue.severity !== 'minor');

// ---------------------------------------------------------------------------
// Recording
// ---------------------------------------------------------------------------

function record(workspace: WorkspaceContext, file: SubmissionEditor, person: Person, request: DecisionRequest, key: { idempotencyKey: string; requestHash: string }): Decision {
  const { summary } = file;
  const { type } = request;
  const analysis = file.latestAnalysis();
  const suggestion = analysis?.recommendation?.action ?? null;
  const override = isOverride(type, suggestion, person.role);
  const guide = analysis ? workspace.guides.version(analysis.guideVersion) : workspace.guides.current();
  const decision: Decision = {
    id: newId('dec'),
    submissionId: summary.id,
    type,
    final: isFinal(type),
    reason: request.reason,
    overrideReason: override ? (request.overrideReason ?? '').trim() : null,
    disagreedWithSuggestion: override,
    suggestionAtDecision: suggestion,
    acknowledgedIssueIds: openIssues(analysis).map((issue) => issue.id).filter((id) => request.acknowledgedIssueIds.includes(id)),
    conditions: type === 'quote' ? request.conditions : [],
    ruleIdsCited: citedRules(request, analysis, guide),
    decidedBy: person.id,
    decidedByName: person.name,
    decidedByRole: person.role,
    authorityLimit: person.authorityLimit,
    tivAtDecision: analysis ? analysis.totals.tiv : summary.tiv,
    at: file.at,
    snapshot: evidenceSnapshot(analysis, file.documents(), guide),
  };
  file.addDecision(decision, key.idempotencyKey, key.requestHash);

  const closes = type === 'quote' || type === 'decline';
  file.update({
    decision: type,
    overridden: decision.final ? override : summary.overridden,
    underwriterId: summary.underwriterId ?? person.id,
    ...(closes ? { decidedAt: file.at, firstResponseAt: summary.firstResponseAt ?? file.at } : {}),
  });
  file.record({
    type: 'decision.recorded',
    summary: `${DECISION_PAST[type]} by ${person.name}. ${decision.reason}`,
    data: {
      decisionId: decision.id, type, reason: decision.reason, conditions: decision.conditions, suggestion, tiv: decision.tivAtDecision, authorityLimit: decision.authorityLimit,
      acknowledgedIssueIds: decision.acknowledgedIssueIds, analysisVersion: decision.snapshot.analysisVersion, guideVersion: decision.snapshot.guideVersion,
      snapshotHash: decision.snapshot.hash, hash: hashOf(decision),
    },
  });
  if (override) {
    file.record({
      type: 'decision.override',
      summary: `${person.name} departed from the suggestion "${ACTION_LABEL[suggestion!].toLowerCase()}". ${decision.overrideReason}`,
      data: { decisionId: decision.id, suggestion, decided: type, reason: decision.overrideReason },
    });
  }
  file.moveTo(DECISION_STATUS[type]);
  handOver(file, person, decision);
  return decision;
}

/** Opens the next person's task and closes the ones this decision settles. */
function handOver(file: SubmissionEditor, person: Person, { type, reason }: Decision): void {
  const { summary } = file;
  const closing = `${DECISION_PAST[type]} by ${person.name}.`;
  const dueAt = addBusinessDays(new Date(file.at), TASK_DUE_BUSINESS_DAYS).toISOString();
  closeTasks(file, type === 'quote' || type === 'decline' ? EVERY_TASK : ['referral', 'returned'], closing);
  switch (type) {
    case 'refer':
      openTask(file, { type: 'referral', title: `Referral: ${summary.insured}`, detail: reason, assigneeId: REFERRAL_AUTHORITY, assigneeRole: 'senior_underwriter', dueAt });
      break;
    case 'return_to_assistant':
      openTask(file, { type: 'returned', title: `Complete ${summary.id}`, detail: reason, assigneeId: summary.assistantId, assigneeRole: 'assistant', dueAt });
      break;
    case 'request_information':
      openTask(file, { type: 'broker_followup', title: `Request information from ${summary.broker.company}`, detail: reason, assigneeId: summary.assistantId, assigneeRole: 'assistant', dueAt });
      break;
  }
}

const RULE_EFFECT_BEHIND: Partial<Record<DecisionType, RuleEffect>> = { quote: 'condition', refer: 'refer', decline: 'decline' };

/** Rules the person names, and the ones that point the same way as the decision. */
function citedRules(request: DecisionRequest, analysis: Analysis | null, guide: GuideVersion): string[] {
  const text = [request.reason, request.overrideReason, ...request.conditions].join(' ');
  const effect = RULE_EFFECT_BEHIND[request.type];
  const supporting = (analysis?.rules ?? []).filter((rule) => rule.outcome === 'triggered' && rule.effect === effect).map((rule) => rule.ruleId);
  return guide.rules.map((rule) => rule.id).filter((id) => supporting.includes(id) || text.includes(id));
}

// ---------------------------------------------------------------------------
// Evidence
// ---------------------------------------------------------------------------

const KEY_FACTS: readonly FactKey[] = ['named_insured', 'mailing_address', 'coverage_lines', 'effective_date', 'current_carrier'];

/** What the person had in front of them, reduced to what a later reader needs to check it. */
export function evidenceSnapshot(analysis: Analysis | null, documents: DocumentRecord[], guide: GuideVersion): EvidenceSnapshot {
  const content: Omit<EvidenceSnapshot, 'hash'> = {
    analysisVersion: analysis?.version ?? 0,
    guideVersion: guide.version,
    guideHash: guide.contentHash,
    documents: documents.map(({ id, filename, sha256, classification }) => ({ id, filename, sha256, docClass: classification?.docClass ?? null })),
    keyFacts: analysis ? keyFacts(analysis) : [],
    openIssues: openIssues(analysis).map(({ id, title, kind, severity }) => ({ id, title, kind, severity })),
    triggeredRules: (analysis?.rules ?? []).filter((rule) => rule.outcome === 'triggered').map(({ ruleId, title, effect }) => ({ id: ruleId, title, effect })),
    recommendation: analysis?.recommendation ? { action: analysis.recommendation.action, summary: analysis.recommendation.summary } : null,
  };
  return { ...content, hash: hashOf(content) };
}

function keyFacts({ facts, totals, losses }: Analysis): EvidenceSnapshot['keyFacts'] {
  const read = KEY_FACTS.flatMap((key) => facts.find((fact) => fact.key === key) ?? []).map((fact) => ({
    label: fact.label,
    display: fact.display,
    source: fact.correction ? `Corrected by ${fact.correction.byName}` : sourceOf(fact.sources[0]),
  }));
  const lossRun = losses.periods[0]?.source ?? losses.claims[0]?.source;
  return [
    ...read,
    { label: 'Total insured value', display: totals.tiv === null ? 'Unknown' : formatMoney(totals.tiv), source: sourceOf(totals.tivSource[0]) },
    { label: 'Locations', display: String(totals.locationCount), source: sourceOf(totals.tivSource[0]) },
    {
      label: 'Losses in five years',
      display: losses.periods.length === 0 ? 'No loss runs on file' : `${plural(losses.stats.fiveYearCount, 'claim')}, ${formatMoney(losses.stats.fiveYearIncurred)}`,
      source: sourceOf(lossRun),
    },
  ];
}

function sourceOf(ref: SourceRef | undefined): string {
  if (!ref) return 'No source on file';
  if (ref.cell) return `${ref.filename}, ${ref.sheet ? `${ref.sheet} ` : ''}${ref.cell}`;
  return ref.page && ref.kind !== 'email' ? `${ref.filename}, page ${ref.page}` : ref.filename;
}
