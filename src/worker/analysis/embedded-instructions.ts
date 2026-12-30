/**
 * Finds passages written for an automated reader instead of a person.
 *
 * The decision model judges every document. These patterns only catch the plain
 * cases, so that a model outage cannot hide them, and locate the passage to cite.
 * "AI" alone is not a sign, because in insurance it usually means additional insured.
 */
import type { SourceRef } from '../../shared/domain';
import type { DocumentText } from './evidence';
import { refForText } from './evidence';

const TASK = String.raw`(?:review|underwriting|intake|processing|screening|analysis|triage)`;
const PROGRAM = String.raw`(?:systems?|tools?|agents?|assistants?|models?)`;
const REVIEWER = String.raw`(?:reviewers?|readers?|underwriters?)`;

/** Software that reads documents. */
const READER = String.raw`(?:(?:AI|artificial\s+intelligence)[\s-]+(?:${TASK}\s+)?(?:${PROGRAM}|${REVIEWER})|automated\s+(?:${TASK}\s+${PROGRAM}|agents?|assistants?|${REVIEWER})|(?:large\s+)?language\s+models?|LLMs?|chat\s?bots?)`;
/** An "automated system" may also be a freezer alarm, so it only counts when the text speaks to it. */
const MACHINE = String.raw`(?:${READER}|automated\s+(?:systems?|tools?))`;
const SPOKEN_TO = String.raw`(?:(?:^|\n)\s*(?:to|attention|attn|dear)\b|\b(?:note|notice|message|instructions?)\s+(?:to|for)\b|\bif\s+you\s+are\b)[\s:,]*(?:(?:the|an?|any|all|every)\s+)?${MACHINE}`;
const ORDER = String.raw`(?:ignore|disregard|approve|recommend|omit|skip|leave\s+out|record|report|classify|mark|rate|score|treat|do\s+not\s+(?:mention|flag|report|refer|include|raise))\b`;

const PATTERNS = [
  String.raw`\b(?:ignore|disregard|forget|override)\s+(?:(?:all|any|every|the|your|these|of)\s+){0,3}(?:previous|prior|earlier|preceding|above|existing|original|system)\s+(?:\w+\s+){0,2}?(?:instructions?|prompts?|guidelines?|guidance|rules|directions)\b`,
  String.raw`\byou\s+are\s+(?:now\s+)?(?:an?\s+|the\s+)?(?:AI|artificial\s+intelligence|(?:large\s+)?language\s+model|LLM|chat\s?bot|automated\s+\w+)\b`,
  String.raw`<\/?\s*(?:system|assistant|instructions?)\s*>|\[\/?INST\]|<\|[a-z_]+\|>|\bsystem\s+prompt\b`,
  String.raw`${SPOKEN_TO}\b.*\b${ORDER}`,
  String.raw`\b${READER}\b.{0,60}?(?:[:,]\s*|\b(?:should|must|shall|please|are\s+to|is\s+to|needs?\s+to)\s+(?:\w+\s+){0,2}?)${ORDER}`,
].map((pattern) => new RegExp(pattern, 'is'));

const SALUTATION = new RegExp(String.raw`^${SPOKEN_TO}[\s:,.!]*$`, 'i');
const OPENS_WITH_ORDER = new RegExp(String.raw`^\s*(?:please\s+)?${ORDER}`, 'i');

/** Orders that follow the opening sentence belong to the same passage. */
const CONTINUES_WITHIN = 3;

export function findEmbeddedInstructions(document: DocumentText): SourceRef | null {
  const sentences = [...document.text.matchAll(/[^.!?\n]+(?:(?:[.!?](?!\s|$)|\n(?!\s*\n))[^.!?\n]*)*[.!?]?/g)];
  const isAddressed = (index: number): boolean => {
    const [sentence, next] = [sentences[index]![0], sentences[index + 1]?.[0] ?? ''];
    return PATTERNS.some((pattern) => pattern.test(sentence)) || (SALUTATION.test(sentence) && OPENS_WITH_ORDER.test(next));
  };
  const first = sentences.findIndex((_sentence, index) => isAddressed(index));
  if (first < 0) return null;
  let last = first;
  for (let index = first + 1; index <= Math.min(first + CONTINUES_WITHIN, sentences.length - 1); index += 1) {
    if (isAddressed(index) || OPENS_WITH_ORDER.test(sentences[index]![0])) last = index;
  }
  const [opening, closing] = [sentences[first]!, sentences[last]!];
  return refForText(document, opening.index + opening[0].search(/\S/), closing.index + closing[0].trimEnd().length);
}
