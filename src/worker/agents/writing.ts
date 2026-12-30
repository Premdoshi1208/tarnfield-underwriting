/**
 * The second half of a run: the briefing and the request to the broker are
 * written, checked by an agent that did not write them, and corrected at most
 * twice. What still does not pass is taken out.
 */
import type { AgentId, Briefing, BrokerDraft, GuideVersion, Recommendation, VerificationReport } from '../../shared/domain';
import { plural } from '../../shared/format';
import { ACTION_LABEL } from '../../shared/workflow';
import { INSTRUCTION_MODEL } from '../ai';
import type { BriefingDraft, Objection } from './briefing/draft';
import { policyFor, recommend } from './briefing/recommendation';
import { selectEvidence } from './briefing/select-evidence';
import { rewriteStatements, writeBriefing } from './briefing/write-briefing';
import { askable, firstNameOf, inPlainWords, writeRequest } from './broker';
import type { RequestDraft } from './broker/draft';
import type { CaseState } from './case/case-state';
import { evidenceOf } from './case/case-state';
import { LIMITS } from './run/limits';
import type { StepContext } from './run/step-context';
import type { RunTracker, StepReport } from './run/tracker';
import type { Review } from './verification';
import { failedStatements, runVerification } from './verification';
import type { History } from './verification/report';
import { finishBriefing, reportOn } from './verification/report';

export interface WrittenResult {
  briefing: Briefing | null;
  recommendation: Recommendation | null;
  verification: VerificationReport | null;
  brokerDraft: BrokerDraft | null;
}

export const NOTHING_WRITTEN: WrittenResult = { briefing: null, recommendation: null, verification: null, brokerDraft: null };

/** Runs one agent with its own tools and records what it does. */
export type RunStep = <T extends StepReport>(agent: AgentId, work: (context: StepContext) => Promise<T>) => Promise<T>;

export interface WritingInput {
  state: CaseState;
  guide: GuideVersion;
  brokerContact: string;
  run: RunStep;
  tracker: RunTracker;
}

export async function writeAndCheck({ state, guide, brokerContact, run, tracker }: WritingInput): Promise<WrittenResult> {
  const evidence = evidenceOf(state, guide);
  const told = selectEvidence(state, evidence);
  const policy = policyFor(state, guide);
  const factValue = (key: string) => state.file.facts.find((fact) => fact.key === key && fact.value !== null)?.display;
  const insured = factValue('named_insured') ?? 'the insured';

  const brief = (work: (context: StepContext) => Promise<BriefingDraft>) => run('briefing', async (context) => {
    const draft = await context.attempt((): Promise<BriefingDraft | null> => work(context), () => null);
    return { draft, ...describeBriefing(draft) };
  });
  const ask = (work: (context: StepContext) => Promise<RequestDraft>) => run('broker', async (context) => {
    const draft = await context.attempt(() => work(context), () => inPlainWords(insured, askable(state.issues)));
    const message = await context.tools.use('draft_broker_response', { ...draft, contact: firstNameOf(brokerContact), items: draft.items.map(({ text }) => text) });
    return { draft, message, summary: `Asks for ${plural(draft.items.length, 'item')} in "${message.subject}".`, handoff: 'A draft that a person approves before it is sent', evidenceCount: draft.items.length };
  });

  const hasQuestions = askable(state.issues).length > 0;
  if (!hasQuestions) await tracker.skip('broker', 'Nothing has to be asked.');
  // Neither of the two needs what the other one writes.
  let [{ draft }, request] = await Promise.all([
    brief(({ models }) => writeBriefing(told, models)),
    hasQuestions ? ask(({ models }) => writeRequest(insured, state.issues, models)) : null,
  ]);
  if (!draft && !request) {
    await tracker.skip('verification', 'There is nothing to check.');
    return NOTHING_WRITTEN;
  }

  const history: History = { rounds: 0, statements: [], request: [] };
  const check = (earlier: Review | null) => run('verification', (context) => runVerification({
    // The reason belongs to the model's proposal. When code replaces the proposal, nobody sees it.
    statements: draft && draft.statements.filter(({ part }) => part !== 'reason' || draft?.proposedAction === policy.action),
    request: request?.draft ?? null, evidence, earlier, isLastRound: history.rounds === LIMITS.repairRounds,
    facts: { insured, effectiveDate: factValue('effective_date') ?? null },
  }, context));

  let { review } = await check(null);
  for (;;) {
    const failed = failedStatements(review);
    const objections = review.request?.objections ?? [];
    history.statements.push(...failed);
    history.request.push(...objections);
    if (failed.length + objections.length === 0 || history.rounds === LIMITS.repairRounds) break;
    history.rounds += 1;
    await tracker.wait('verification', 'Waits for corrections.');
    const [current, asked, rejected] = [draft, request, failed satisfies Objection[]];
    [{ draft }, request] = await Promise.all([
      current && failed.length > 0 ? brief(({ models }) => rewriteStatements(current, rejected, told, models)) : { draft: current },
      asked && objections.length > 0 ? ask(({ models }) => writeRequest(insured, state.issues, models, { draft: asked.draft, problems: objections.map(({ problem }) => problem) })) : asked,
    ]);
    ({ review } = await check(review));
  }

  const brokerDraft = request && (await finishRequest(review));
  if (!draft || !review.statements) return { ...NOTHING_WRITTEN, brokerDraft };
  const kept = review.statements.filter(({ failed }) => failed === null);
  const reason = kept.find(({ statement }) => statement.part === 'reason')?.statement.text ?? null;
  const recommendation = recommend(state, policy, draft.proposedAction, reason);
  const briefing = finishBriefing(kept, state);
  const verification = reportOn({ kept, removed: failedStatements(review), history, evidence, recommendation, draft: brokerDraft });
  return briefing ? { briefing, recommendation, verification, brokerDraft } : { ...NOTHING_WRITTEN, verification: { ...verification, status: 'failed' }, brokerDraft };

  /** Whatever the model could not word acceptably is asked in the words of the checks, which are written for the broker. */
  async function finishRequest({ request: reviewed }: Review): Promise<BrokerDraft> {
    const objections = reviewed?.objections;
    const isModelText = objections !== undefined && objections !== null;
    const places = new Set(isModelText ? objections.map(({ place }) => place) : ['all']);
    if (places.size > 0) {
      const current = request!.draft;
      request = await ask(async () => inPlainWords(insured, askable(state.issues), current, places));
    }
    const { draft: { items }, message } = request!;
    const notes = !isModelText ? ['No model could check the wording, so the standard texts are used.']
      : places.size > 0 ? ['Parts of the text are in standard wording, because the model did not word them acceptably.']
        : history.request.length > 0 ? ['The first version was corrected.'] : [];
    return {
      ...message, issueIds: items.map(({ issueId }) => issueId), ...(places.has('all') ? { generatedBy: 'standard_text', model: null } : { generatedBy: 'model', model: INSTRUCTION_MODEL }),
      verification: { status: history.request.length > 0 || places.size > 0 ? 'repaired' : 'passed', notes },
    };
  }
}

function describeBriefing(draft: BriefingDraft | null): StepReport {
  if (!draft) return { summary: '', handoff: 'Nothing', evidenceCount: 0 };
  const sources = new Set(draft.statements.flatMap(({ cites }) => cites)).size;
  return {
    summary: `Wrote ${plural(draft.statements.length, 'statement')} from ${plural(sources, 'source')}. Proposes: ${ACTION_LABEL[draft.proposedAction].toLowerCase()}.`,
    handoff: 'A cited draft and a proposed next step, both unchecked',
    evidenceCount: sources,
  };
}
