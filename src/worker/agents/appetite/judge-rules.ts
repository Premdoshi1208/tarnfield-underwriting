/**
 * Answers the guide's questions that need judgement. The decision model reads
 * numbered passages from the file, gives a probability and names the passage it
 * relies on. Every such rule is asked, also one that the search did not bring up.
 */
import type { Fact, GuideRule, GuideVersion, RuleFinding, RuleOutcome, SourceRef } from '../../../shared/domain';
import { closingQuote, formatPercent } from '../../analysis/text';
import type { DecisionQuestion, ModelGateway } from '../../contracts';
import { searchDocument } from '../../documents';
import type { CaseDocument } from '../case/case-documents';
import type { CaseState } from '../case/case-state';
import { choiceIn, yesIn } from '../run/decisions';
import { oneLine, shorten } from '../run/prompt';

interface Passage {
  /** What the model reads. */
  text: string;
  /** What people read. A line that was found by search stands for itself, without the lines around it. */
  quote: string;
  ref: SourceRef;
  /** The fact it comes from, if it is one. */
  factId: string | null;
}

const TRIGGERED_ABOVE = 0.7;
const SATISFIED_BELOW = 0.3;

const HITS_PER_RULE = 2;
const LEAST_SCORE = 0.2;
const MAX_PASSAGES = 14;
const PASSAGE_LENGTH = 300;

/** From where to where a place reaches. An answer that wraps inside a column of a form is in several pieces and only names its lines. */
function reachOf({ docId, start, end, lineIds }: SourceRef, documents: CaseDocument[]): { start: number; end: number } | null {
  if (start !== undefined && end !== undefined) return { start, end };
  const lines = documents.find(({ record }) => record.id === docId)?.parsed.lines?.filter(({ id }) => lineIds?.includes(id)) ?? [];
  return lines.length > 0 ? { start: lines[0]!.start, end: lines.at(-1)!.end } : null;
}

/** Whether two places overlap or are at most `distance` characters apart. */
function isSamePlace(documents: CaseDocument[], a: SourceRef, b: SourceRef, distance = 0): boolean {
  const [first, second] = [reachOf(a, documents), reachOf(b, documents)];
  return a.docId === b.docId && first !== null && second !== null && first.start < second.end + distance && second.start < first.end + distance;
}

/** The answer to one question on a form, with its label. */
const ONE_ANSWER = 250;

/** What the business does comes first, then its hazards and buildings, then lines with the words of a rule. */
function collectPassages(rules: GuideRule[], { file, context }: CaseState, documents: CaseDocument[]): Passage[] {
  const isAboutOperations = ({ key, group, value }: Fact) => value !== null && (key === 'business_description' || group === 'hazards');
  const passage = (text: string, ref: SourceRef, factId: string | null): Passage => ({ text, quote: text, ref, factId });
  const about = file.facts.filter(isAboutOperations);
  const stated = about.map(({ id, label, display, sources }) => passage(`${label}: ${display}`, sources[0]!, id));
  const buildings = file.locations.flatMap(({ occupancy, sources }) => (occupancy && sources.occupancy ? [passage(`Building used as: ${occupancy}`, sources.occupancy, null)] : []));
  const letters = documents.filter(({ docClass }) => docClass === 'application' || docClass === 'supporting' || docClass === 'broker_correspondence');
  const hits = rules.flatMap(({ keywords }) => letters
    .flatMap((document) => keywords.flatMap((keyword) => searchDocument(document, keyword, 1)))
    .filter(({ score }) => score >= LEAST_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, HITS_PER_RULE))
    .map(({ ref, text }): Passage => ({ text, quote: ref.quote, ref, factId: null }));

  // What a document says to an automated reader is not a description of the risk.
  const orders = (context.embeddedInstructions ?? []).flatMap(({ ref }) => ref ?? []);
  // An answer that another document has replaced must not speak against the new one.
  const replaced = about.flatMap(({ alternates }) => alternates.map(({ source }) => source));
  const isUsable = ({ ref, factId }: Passage) => !orders.some((order) => isSamePlace(documents, order, ref)) && (factId !== null || !replaced.some((other) => isSamePlace(documents, other, ref, ONE_ANSWER)));
  const kept: Passage[] = [];
  for (const each of [...stated, ...buildings, ...hits].filter(isUsable)) {
    const text = shorten(oneLine(each.text), PASSAGE_LENGTH);
    if (kept.length < MAX_PASSAGES && !kept.some((other) => other.text === text || isSamePlace(documents, other.ref, each.ref))) kept.push({ ...each, text });
  }
  return kept;
}

const NONE = 'none';

const questionsOf = ({ rules }: GuideVersion): GuideRule[] => rules.filter(({ evaluation }) => evaluation === 'judgement');

/** What is known when no model answers. */
export const unjudgedRules = (guide: GuideVersion): RuleFinding[] =>
  questionsOf(guide).map((rule) => ({ ...finding(rule, guide, { outcome: 'undetermined', explanation: 'Not judged, because no model answered.' }), isUnchecked: true }));

export async function judgeRules(guide: GuideVersion, state: CaseState, documents: CaseDocument[], models: ModelGateway): Promise<RuleFinding[]> {
  const rules = questionsOf(guide);
  const passages = collectPassages(rules, state, documents);
  if (rules.length === 0) return [];
  if (passages.length === 0) return rules.map((rule) => finding(rule, guide, { outcome: 'undetermined', explanation: 'No document describes the operations, so this could not be judged.' }));

  const numbers = Object.fromEntries([...passages.map((_passage, index): [string, null] => [`passage_${index + 1}`, null]), [NONE, null]]);
  const questions = Object.fromEntries(rules.flatMap((rule): Array<[string, DecisionQuestion]> => [
    [rule.id, { type: 'noul', instructions: rule.question ?? rule.text }],
    [`${rule.id}_source`, { type: 'choice', instructions: `Which passage answers this best? ${rule.question ?? rule.text}`, criteria: numbers }],
  ]));
  const { value, record } = await models.decide({
    purpose: `Judge ${rules.map(({ id }) => id).join(', ')}`, state: `Passages from the submission:\n${passages.map(({ text }, index) => `passage_${index + 1}: ${text}`).join('\n')}`, questions,
  });

  return rules.map((rule) => {
    const probability = yesIn(value, rule.id) ?? 0.5;
    const chosen = choiceIn(value, `${rule.id}_source`)?.choice;
    const passage = passages.find((_passage, index) => chosen === `passage_${index + 1}`);
    const outcome = outcomeOf(rule, probability);
    const evidence = passage && (outcome === 'triggered' || outcome === 'undetermined') ? passage : undefined;
    return { ...finding(rule, guide, { outcome, explanation: explain(outcome, probability, evidence) }), probability, model: record.model, evidence: evidence ? [evidence.ref] : [], factIds: evidence?.factId ? [evidence.factId] : [] };
  });
}

/** A business that is not clearly one of the target classes is simply not one. That is no open question. */
function outcomeOf({ effect }: GuideRule, probability: number): RuleOutcome {
  if (probability > TRIGGERED_ABOVE) return 'triggered';
  if (effect === 'eligible') return 'not_applicable';
  return probability < SATISFIED_BELOW ? 'satisfied' : 'undetermined';
}

const finding = ({ id, title, section, effect }: GuideRule, { version }: GuideVersion, result: Pick<RuleFinding, 'outcome' | 'explanation'>): RuleFinding =>
  ({ ruleId: id, guideVersion: version, title, section, effect, method: 'model_judgement', evidence: [], factIds: [], ...result });

function explain(outcome: RuleOutcome, probability: number, passage: Passage | undefined): string {
  const said = passage ? `${passage.ref.filename} says ${closingQuote(shorten(oneLine(passage.quote), PASSAGE_LENGTH))} ` : '';
  const percent = formatPercent(Math.round(probability * 100));
  if (outcome === 'triggered') return `${said}The probability that this rule applies was judged at ${percent}.`;
  if (outcome === 'satisfied') return `Nothing in the file points to this. The probability was judged at ${percent}.`;
  if (outcome === 'not_applicable') return `The business is not clearly one of these classes. The probability was judged at ${percent}.`;
  return `${said}The file does not settle whether this rule applies. The probability was judged at ${percent}, so a person should look.`;
}
