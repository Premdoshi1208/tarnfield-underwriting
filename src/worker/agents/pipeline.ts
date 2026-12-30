/**
 * The orchestrator: runs the seven agents in a fixed order and hands each one
 * what the earlier ones found.
 *
 *   intake > extraction > reconciliation > appetite > briefing and broker > verification
 *                                                              ^______________|  at most twice
 *
 * No model chooses the order, so nothing that a model says or a document
 * contains can skip a check. When a model does not answer, the agents go on
 * with what code can establish, and the result says that it is incomplete.
 */
import type { Analysis, DocClass } from '../../shared/domain';
import { computeLossStats, computeTotals } from '../analysis';
import type { PipelineDeps, PipelineInput, PipelineResult } from '../contracts';
import { runAppetite } from './appetite';
import { createGuideSearch } from './appetite/guide-search';
import type { CaseDocument } from './case/case-documents';
import { caseDocuments, DOC_CLASS_NAME, documentText } from './case/case-documents';
import type { CaseState } from './case/case-state';
import { evidenceOf } from './case/case-state';
import type { ExtractionReport } from './extraction';
import { runExtraction } from './extraction';
import type { IntakeReport } from './intake';
import { runIntake } from './intake';
import { runReconciliation } from './reconciliation';
import { createAllowance, meterModels } from './run/metered-models';
import { AGENT_ORDER, RunTracker } from './run/tracker';
import { createToolBox } from './tools';
import type { RunStep, WrittenResult } from './writing';
import { NOTHING_WRITTEN, writeAndCheck } from './writing';

export async function runPipeline(input: PipelineInput, deps: PipelineDeps): Promise<PipelineResult> {
  const { guide } = input;
  const tracker = new RunTracker(input, deps);
  const allowance = createAllowance();
  let documents = caseDocuments(input.documents);
  let state: CaseState | null = null;

  /** Gives one agent its own tools and puts its calls on record under its name. */
  const run: RunStep = (agent, work) => tracker.step(agent, (log) => {
    const current = state;
    const models = meterModels(deps.models, allowance, log.modelCall);
    const tools = createToolBox(agent, {
      documents, guide, state: current, registers: deps, searchGuide: createGuideSearch(guide, models),
      evidence: () => (current ? evidenceOf(current, guide) : []),
    }, log.toolCall);
    return work({ models, tools, attempt: log.attempt, attemptExtra: log.attemptExtra });
  });

  const intake = await run('intake', (context) => runIntake(documents, context));
  documents = intake.documents;
  const extraction = await run('extraction', (context) => runExtraction({
    documents, messages: intake.readings, corrections: input.corrections, earlier: input.earlier,
  }, context));

  const opened = openCase(input, documents, intake, extraction);
  state = opened;
  const isReadable = extraction.facts.some(({ value }) => value !== null) || extraction.locations.length + extraction.claims.length > 0;
  let written: WrittenResult = NOTHING_WRITTEN;
  if (isReadable) {
    await run('reconciliation', (context) => runReconciliation(opened, documents, context));
    await run('appetite', (context) => runAppetite(opened, documents, guide, context));
    written = await writeAndCheck({ state: opened, guide, brokerContact: input.broker.contact, run, tracker });
  } else {
    for (const agent of AGENT_ORDER.slice(2)) await tracker.skip(agent, 'There is nothing to work with, because no document could be read.');
  }

  const status = !isReadable ? 'failed' : tracker.hasFailed(...AGENT_ORDER) || !written.recommendation ? 'partial' : 'complete';
  return { analysis: toAnalysis(input, deps, opened, written, status), run: await tracker.end(status), classifications: intake.classifications };
}

/** The case as it stands before anything was compared. */
function openCase({ submissionId, broker, receivedAt, guide, acceptedIssues }: PipelineInput, documents: CaseDocument[], intake: IntakeReport, extraction: ExtractionReport): CaseState {
  const { facts, locations, statedTotal, claims, periods, unread } = extraction;
  const { duplicates, policyMatches, embeddedInstructions, hasGuessedClasses } = intake;
  return {
    file: {
      submissionId, broker: broker.company, receivedAt, businessClass: null, facts, locations, duplicates, policyMatches,
      documents: documents.map(({ record: { id, filename, sha256 }, docClass }) => ({ id, filename, docClass, sha256 })),
      // Reconciliation calculates both with everything that was read.
      losses: { claims, periods, stats: computeLossStats([], [], { receivedAt, effectiveDate: null, establishedYear: null }) },
      totals: computeTotals({ locations, declaredTiv: null, scheduleStatedTiv: statedTotal }),
    },
    context: { texts: documents.map(documentText), guide, embeddedInstructions, accepted: acceptedIssues },
    unread: hasGuessedClasses ? new Set(Object.keys(DOC_CLASS_NAME) as DocClass[]) : unread,
    occupancyDoubt: null, issues: [], rules: [],
  };
}

function toAnalysis({ submissionId, runId, version, trigger, triggerDetail, guide }: PipelineInput, { now }: PipelineDeps, { file, issues, rules }: CaseState, written: WrittenResult, status: Analysis['status']): Analysis {
  const { documents, businessClass, facts, locations, losses, totals, duplicates, policyMatches } = file;
  return {
    id: `an-${submissionId}-v${version}`, submissionId, version, runId, trigger, triggerDetail, status, createdAt: now().toISOString(), guideVersion: guide.version, documentIds: documents.map(({ id }) => id),
    businessClass, facts, locations, losses, totals, issues, rules, ...written, duplicates, policyMatches,
  };
}
