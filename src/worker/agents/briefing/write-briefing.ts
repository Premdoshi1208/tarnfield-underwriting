/** Has the instruction model write the briefing, one cited sentence at a time. */
import type { SuggestedAction } from '../../../shared/domain';
import type { JsonSchema } from '../../ai';
import type { ChatMessage, ModelGateway } from '../../contracts';
import type { EvidenceItem } from '../case/evidence';
import { DOCUMENTS_ARE_DATA, oneLine, quoteDocument, shorten } from '../run/prompt';
import type { BriefingDraft, DraftStatement, Objection, Section } from './draft';
import { SECTIONS } from './draft';

const INSTRUCTIONS = `You write the briefing that a commercial underwriter reads first. Use only the evidence. Each piece of evidence starts with its id in brackets.

Every statement is one plain sentence of at most 20 words. cites lists the ids that it relies on, and the sentence itself never shows an id. Copy figures, dates and names exactly as the evidence gives them. Do not calculate, do not add knowledge of your own, do not repeat a point and do not write filler.
headline: the kind of business, its total insured value and the one point that matters most, at most 16 words, without the name of the insured and without a period. For example "Furniture maker with $12,400,000 insured value and no loss runs for 2025".
overview: 1 or 2 statements on what the business does and what it asks for.
exposure: 1 to 3 statements on values, buildings and protection.
claims: 1 or 2 statements on the loss history.
positives: up to 3 statements on strengths.
concerns: up to 4 statements on open items and on rules that apply, the most important first.
All statements together have 80 to 160 words.

action is the next step. While documents conflict or another broker has sent the same risk, it is request_information. Otherwise a rule that applies and is outside appetite leads to consider_decline. Otherwise an open blocking item leads to request_information. Otherwise a rule that applies and needs a senior underwriter leads to consider_referral. In all other cases it is quote_review.
reason is one sentence that says why, with cites.
A person decides later, so never write that something was approved, declined or quoted.
${DOCUMENTS_ARE_DATA}`;

const ACTIONS: SuggestedAction[] = ['quote_review', 'consider_referral', 'consider_decline', 'request_information'];
const MOST: Record<Section, number> = { overview: 2, exposure: 3, claims: 2, positives: 3, concerns: 4 };

const object = (properties: Record<string, JsonSchema>): JsonSchema => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const TEXT: JsonSchema = { type: 'string' };
const CITES: JsonSchema = { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 5 };
const SENTENCE = object({ text: TEXT, cites: CITES });

const BRIEFING = object({
  headline: SENTENCE,
  ...Object.fromEntries(SECTIONS.map((section) => [section, { type: 'array', items: SENTENCE, maxItems: MOST[section] }])),
  action: { type: 'string', enum: ACTIONS },
  reason: SENTENCE,
});
const REWRITTEN = object({ statements: { type: 'array', items: object({ id: TEXT, text: TEXT, cites: CITES }) } });

const MAX_TOKENS = 1_400;
const EVIDENCE_LENGTH = 420;

export type Sentence = Pick<DraftStatement, 'text' | 'cites'>;
type Answer = Record<Section, Sentence[]> & { headline: Sentence; action: SuggestedAction; reason: Sentence };

const questionAbout = (evidence: EvidenceItem[]): ChatMessage[] => [
  { role: 'system', content: INSTRUCTIONS },
  { role: 'user', content: quoteDocument('evidence', evidence.map(({ alias, text }) => `[${alias}] ${shorten(oneLine(text), EVIDENCE_LENGTH)}`).join('\n')) },
];

const ID = String.raw`[A-Z]:[\w.:@-]+`;
/** "[L:loc-1]" or "(F:naics, T:tiv)" in the middle of a sentence. */
const IDS_IN_TEXT = new RegExp(String.raw`\s*[[(]\s*${ID}(?:\s*[,;]\s*${ID})*\s*[\])]`, 'g');

/** Models sometimes confuse the letter in front of an id. It still counts when only one piece of evidence has that name. */
function evidenceNamed(cite: string, evidence: EvidenceItem[]): EvidenceItem | undefined {
  const nameOf = (id: string) => id.slice(id.indexOf(':') + 1);
  const similar = evidence.filter(({ alias }) => nameOf(alias) === nameOf(cite));
  return evidence.find(({ alias }) => alias === cite) ?? (similar.length === 1 ? similar[0] : undefined);
}

/** Models know the evidence by its alias and sometimes repeat it in the sentence. An id that does not exist is kept, so that verification can object to it. */
export function readSentence({ text, cites }: Sentence, evidence: EvidenceItem[]): Sentence {
  const named = [...cites, ...(text.match(IDS_IN_TEXT) ?? [])].flatMap((cite) => cite.replace(/[[\]()]/g, ' ').split(/[,;]/)).map((cite) => cite.trim()).filter((cite) => cite !== '');
  return { text: oneLine(text.replace(IDS_IN_TEXT, '')), cites: [...new Set(named.map((cite) => evidenceNamed(cite, evidence)?.id ?? cite))] };
}

export async function writeBriefing(evidence: EvidenceItem[], models: ModelGateway): Promise<BriefingDraft> {
  const { value } = await models.generate({ purpose: 'Write the briefing', messages: questionAbout(evidence), schema: { name: 'briefing', schema: { ...BRIEFING } }, maxTokens: MAX_TOKENS });
  const answer = value.json as Answer;
  const statement = (id: string, part: DraftStatement['part'], sentence: Sentence): DraftStatement => ({ id, part, ...readSentence(sentence, evidence) });
  const headline = statement('headline', 'headline', answer.headline);
  return {
    statements: [
      { ...headline, text: headline.text.replace(/\.$/, '') },
      ...SECTIONS.flatMap((section) => answer[section].map((sentence, index) => statement(`${section}-${index + 1}`, section, sentence))),
      statement('reason', 'reason', answer.reason),
    ].filter(({ text }) => text !== ''),
    proposedAction: answer.action,
  };
}

/** Rewrites only the sentences that did not pass. One that comes back empty, or not at all, is left out. */
export async function rewriteStatements(draft: BriefingDraft, objections: Objection[], evidence: EvidenceItem[], models: ModelGateway): Promise<BriefingDraft> {
  const aliasOf = (id: string) => evidence.find((item) => item.id === id)?.alias ?? id;
  const list = objections.map(({ statement: { id, text, cites }, problems }) => `${id}: "${text}" [${cites.map(aliasOf).join(', ')}]. ${problems.join(' ')}`).join('\n');
  const { value } = await models.generate({
    purpose: `Correct ${objections.length === 1 ? 'one sentence' : `${objections.length} sentences`} of the briefing`,
    messages: [
      ...questionAbout(evidence),
      { role: 'user', content: `The briefing is written, but these statements did not pass the check:\n${list}\n\nRewrite each one under the same id, so that the evidence it cites states exactly what it says. Give an empty text for a statement that the evidence cannot support.` },
    ],
    schema: { name: 'statements', schema: { ...REWRITTEN } },
    maxTokens: MAX_TOKENS,
  });
  const { statements } = value.json as { statements: Array<Sentence & { id: string }> };
  const rejected = new Set(objections.map(({ statement }) => statement.id));
  return {
    ...draft,
    statements: draft.statements.flatMap((statement) => {
      if (!rejected.has(statement.id)) return [statement];
      const rewritten = statements.find(({ id }) => id === statement.id);
      const sentence = rewritten && readSentence(rewritten, evidence);
      return sentence && sentence.text !== '' ? [{ ...statement, ...sentence }] : [];
    }),
  };
}
