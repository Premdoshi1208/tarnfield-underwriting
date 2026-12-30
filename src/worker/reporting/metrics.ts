/**
 * Figures for the overview and performance pages.
 *
 * Three kinds that must not be mixed up:
 *  - `history` describes the seeded submissions. Its averages leave out what
 *    reviewers did to those submissions in this workspace.
 *  - `live` counts only what happened in this workspace.
 *  - The breakdowns cover every submission, because they link to lists that
 *    show every submission.
 */
import type {
  AgentRun, AuditEvent, Decision, DecisionType, EventType, GuideVersion, LiveMetricBlock, MetricBlock, Metrics, SubmissionStatus, SubmissionSummary,
} from '../../shared/domain';
import { businessDaysBetween } from '../../shared/format';
import { ASSISTANTS, UNDERWRITERS } from '../../shared/people';
import type { SeedIndex } from '../../shared/seed';
import { FINAL_DECISIONS, TRANSITIONS, isDecided, isOpen } from '../../shared/workflow';
import { MISSING_ITEM_LABEL } from './labels';
import { stageWaits } from './stage-time';

export interface MetricsInput {
  summaries: SubmissionSummary[];
  /** Seeded and live events. */
  events: AuditEvent[];
  runs: AgentRun[];
  /** Seeded and live decisions. */
  decisions: Decision[];
  /** Guide that supplies the rule titles. */
  rules: GuideVersion;
  baselineWeekly: SeedIndex['baselineWeekly'];
  now: Date;
}

export function computeMetrics(input: MetricsInput): Metrics {
  const { summaries, events, now } = input;
  const live = events.filter((event) => event.origin === 'live');
  const workspaceStart = live.reduce<string | null>((first, { at }) => (first === null || at < first ? at : first), null);
  const happenedHere = (at: string) => workspaceStart !== null && at >= workspaceStart;
  const open = summaries.filter((s) => isOpen(s.status));
  const outcomes = finalDecisions(input);
  return {
    generatedAt: now.toISOString(),
    history: historyBlock(summaries.filter((s) => s.origin === 'seed'), outcomes, now, happenedHere),
    live: liveBlock(live, input.runs, happenedHere),
    byStatus: (Object.keys(TRANSITIONS) as SubmissionStatus[]).map((status) => ({ status, count: summaries.filter((s) => s.status === status).length })),
    workload: UNDERWRITERS.map((person) => {
      const own = open.filter((s) => s.underwriterId === person.id);
      const closed = outcomes.filter((outcome) => outcome.type !== 'refer' && outcome.by === person.id);
      return { personId: person.id, name: person.name, role: person.role, open: own.length, decided: closed.length, tiv: totalTiv(own) };
    }),
    assistantWorkload: ASSISTANTS.map((person) => ({ personId: person.id, name: person.name, open: open.filter((s) => s.assistantId === person.id).length })),
    missingItems: missingItems(open),
    aging: aging(open, now),
    bottlenecks: stageWaits(summaries, events, now),
    referralReasons: referralReasons(input),
    weekly: input.baselineWeekly.map(({ weekStart, received, decided }) => ({ weekStart, received, decided })),
    decisions: {
      quote: outcomes.filter((outcome) => outcome.type === 'quote').length,
      decline: outcomes.filter((outcome) => outcome.type === 'decline').length,
      refer: outcomes.filter((outcome) => outcome.type === 'refer').length,
      overridden: outcomes.filter((outcome) => outcome.departed).length,
      total: outcomes.length,
    },
  };
}

// ---- Decisions ------------------------------------------------------------------

/** A quote, decline or referral, reduced to what the figures need. */
interface Outcome {
  submissionId: string;
  type: DecisionType;
  by: string | null;
  at: string | null;
  hadSuggestion: boolean;
  departed: boolean;
}

/** Uses decision records, and the inbox row for submissions whose records were not supplied. */
function finalDecisions({ decisions, summaries }: MetricsInput): Outcome[] {
  const recorded = decisions.filter((d) => d.final).map((d): Outcome => ({
    submissionId: d.submissionId, type: d.type, by: d.decidedBy, at: d.at, hadSuggestion: d.suggestionAtDecision !== null, departed: d.disagreedWithSuggestion,
  }));
  const known = new Set(decisions.map((d) => d.submissionId));
  const rows = summaries.flatMap((s): Outcome[] =>
    s.decision === null || known.has(s.id) || !FINAL_DECISIONS.includes(s.decision)
      ? []
      : [{ submissionId: s.id, type: s.decision, by: isDecided(s.status) ? s.underwriterId : null, at: s.decidedAt, hadSuggestion: s.suggestion !== null, departed: s.overridden }]);
  return [...recorded, ...rows];
}

function referralReasons({ decisions, rules }: MetricsInput): Metrics['referralReasons'] {
  const reasons = new Map<string, { title: string; count: number }>();
  const titles = new Map(rules.rules.map((rule) => [rule.id, rule.title]));
  for (const { snapshot } of decisions.filter((d) => d.type === 'refer')) {
    for (const rule of snapshot.triggeredRules.filter((r) => r.effect === 'refer')) {
      const count = (reasons.get(rule.id)?.count ?? 0) + 1;
      reasons.set(rule.id, { title: titles.get(rule.id) ?? rule.title, count });
    }
  }
  return [...reasons].map(([ruleId, reason]) => ({ ruleId, ...reason })).sort((a, b) => b.count - a.count || a.ruleId.localeCompare(b.ruleId));
}

// ---- Seeded history ----------------------------------------------------------------

function historyBlock(seeded: SubmissionSummary[], outcomes: Outcome[], now: Date, happenedHere: (at: string) => boolean): MetricBlock {
  const open = seeded.filter((s) => isOpen(s.status));
  const unanswered = open.filter((s) => s.firstResponseAt === null);
  const due = unanswered.filter((s) => new Date(s.dueAt) > now);
  const responses = seeded.flatMap((s) => (s.firstResponseAt && !happenedHere(s.firstResponseAt) ? [businessDaysBetween(new Date(s.receivedAt), new Date(s.firstResponseAt))] : []));
  const ids = new Set(seeded.map((s) => s.id));
  const compared = outcomes.filter((outcome) => ids.has(outcome.submissionId) && outcome.hadSuggestion && !(outcome.at && happenedHere(outcome.at)));
  return {
    submissions: seeded.length,
    open: open.length,
    overdue: unanswered.length - due.length,
    dueSoon: due.filter((s) => businessDaysBetween(now, new Date(s.dueAt)) <= 1).length,
    averageFirstResponseDays: average(responses),
    awaitingInformationPercent: open.length === 0 ? 0 : (100 * open.filter((s) => s.status === 'needs_info' || s.status === 'awaiting_broker').length) / open.length,
    pipelineTiv: totalTiv(open),
    overrideRate: compared.length === 0 ? null : compared.filter((outcome) => outcome.departed).length / compared.length,
  };
}

// ---- This workspace -----------------------------------------------------------------

function liveBlock(events: AuditEvent[], allRuns: AgentRun[], happenedHere: (at: string) => boolean): LiveMetricBlock {
  const runs = allRuns.filter((run) => happenedHere(run.startedAt));
  const seconds = runs.flatMap((run) => (run.durationMs !== null && (run.status === 'complete' || run.status === 'partial') ? [run.durationMs / 1000] : []));
  const count = (type: EventType) => events.filter((event) => event.type === type).length;
  return {
    runs: runs.length,
    averagePreparationSeconds: average(seconds),
    medianPreparationSeconds: median(seconds),
    decisions: count('decision.recorded'),
    corrections: count('fact.corrected'),
    brokerRequests: count('broker.request_approved'),
    neurons: Math.round(100 * runs.reduce((sum, run) => sum + run.totals.neurons, 0)) / 100,
    modelCalls: runs.reduce((sum, run) => sum + run.totals.modelCalls, 0),
  };
}

// ---- Open work ------------------------------------------------------------------------

function missingItems(open: SubmissionSummary[]): Metrics['missingItems'] {
  return Object.entries(MISSING_ITEM_LABEL)
    .map(([code, label]) => ({ code, label, count: open.filter((s) => s.issueCodes.includes(code)).length }))
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/** Upper limits in business days. The first response is due after three. */
const AGE_BUCKETS: Array<[bucket: string, below: number]> = [['Under 1 day', 1], ['1 to 2 days', 2], ['2 to 3 days', 3], ['3 to 5 days', 5], ['Over 5 days', Infinity]];

function aging(open: SubmissionSummary[], now: Date): Metrics['aging'] {
  const bucketOf = (s: SubmissionSummary) => {
    const age = businessDaysBetween(new Date(s.receivedAt), now);
    return AGE_BUCKETS.find(([, below]) => age < below)![0];
  };
  return AGE_BUCKETS.map(([bucket]) => {
    const submissionIds = open.filter((s) => bucketOf(s) === bucket).map((s) => s.id);
    return { bucket, count: submissionIds.length, submissionIds };
  });
}

// ---- Arithmetic --------------------------------------------------------------------------

/** Unknown values add nothing. */
const totalTiv = (summaries: SubmissionSummary[]) => summaries.reduce((sum, s) => sum + (s.tiv ?? 0), 0);

const average = (values: number[]) => (values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length);

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}
