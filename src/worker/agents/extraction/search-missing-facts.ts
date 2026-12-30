/**
 * Looks through all documents for important values that the forms leave blank.
 * The instruction model chooses what to search for. What it returns has to be
 * printed at the place it names, and the decision model checks it like any other value.
 */
import type { Fact, FactKey } from '../../../shared/domain';
import type { JsonSchema } from '../../ai';
import type { ChatMessage } from '../../contracts';
import { groundQuote } from '../../documents';
import type { CaseDocument } from '../case/case-documents';
import { describeDocument, findDocument } from '../case/case-documents';
import { LIMITS } from '../run/limits';
import { DOCUMENTS_ARE_DATA, quoteDocument } from '../run/prompt';
import type { StepContext } from '../run/step-context';
import { runToolLoop } from '../run/tool-loop';
import { checkValues } from './check-values';
import { FACTS } from './fact-catalog';
import { groundValue } from './ground-value';
import type { Reading, Statement } from './statement';

/** Guide checks, or a request to the broker, depend on these. */
const IMPORTANT: ReadonlySet<FactKey> = new Set<FactKey>(['named_insured', 'effective_date', 'year_established', 'annual_revenue', 'gl_each_occurrence', 'gl_general_aggregate', 'application_signed_date']);

export function importantGaps(facts: Fact[], hasSchedule: boolean): FactKey[] {
  const isWanted = (key: FactKey) => IMPORTANT.has(key) || (key === 'declared_tiv' && !hasSchedule);
  return facts.filter(({ key, status }) => status === 'missing' && isWanted(key)).map(({ key }) => key);
}

const INSTRUCTIONS = `You look for values that are missing from an insurance submission. The forms leave them blank, but another document or another page may give them.
Search for words that would be printed next to the value. Read a document when a passage is not enough. Stop as soon as everything is found, or when two searches in a row bring nothing new.
${DOCUMENTS_ARE_DATA}`;

const FINAL_QUESTION = `List the values that you found. Copy value and quote exactly as printed. The quote is the line that states the value for this submission. Leave out everything that is not stated. Never work out or guess a value, and never take the date of another event.`;

const PASSAGES_PER_DOCUMENT = 2;
const MAX_TOKENS = 700;

interface Found {
  values: Array<{ fact: string; value: string; document: string; quote: string }>;
}

const schemaFor = (keys: FactKey[], documents: CaseDocument[]): JsonSchema => ({
  type: 'object',
  properties: {
    values: {
      type: 'array',
      maxItems: keys.length * 2,
      items: {
        type: 'object',
        properties: { fact: { type: 'string', enum: keys }, value: { type: 'string' }, document: { type: 'string', enum: documents.map(({ alias }) => alias) }, quote: { type: 'string' } },
        required: ['fact', 'value', 'document', 'quote'],
        additionalProperties: false,
      },
    },
  },
  required: ['values'],
  additionalProperties: false,
});

export async function searchMissingFacts(keys: FactKey[], documents: CaseDocument[], { models, tools }: StepContext): Promise<Reading[]> {
  const known = await Promise.all(keys.map((key) => tools.use('search_document', { query: FACTS[key].printedAs[0]! })));
  const passages = [...new Set(known.flatMap((hits) => hits.slice(0, PASSAGES_PER_DOCUMENT).map(({ document, hit }) => quoteDocument(`${document.alias} ${document.record.filename}`, hit.text))))];
  const opening: ChatMessage[] = [
    { role: 'system', content: INSTRUCTIONS },
    {
      role: 'user',
      content: [
        `Missing: ${keys.map((key) => `${key} (${FACTS[key].label.toLowerCase()})`).join(', ')}.`,
        `Documents: ${documents.map(describeDocument).join('; ')}.`,
        passages.length > 0 ? `Passages with the usual words:\n${passages.join('\n')}` : 'No passage contains the usual words.',
      ].join('\n'),
    },
  ];
  const { messages } = await runToolLoop({ purpose: `Search for ${keys.map((key) => FACTS[key].label.toLowerCase()).join(', ')}`, messages: opening, tools: ['search_document', 'read_document'], turns: LIMITS.searchTurns }, { models, tools });
  const { value, record } = await models.generate({
    purpose: 'List the values that were found', messages: [...messages, { role: 'user', content: FINAL_QUESTION }], schema: { name: 'found_values', schema: { ...schemaFor(keys, documents) } }, maxTokens: MAX_TOKENS,
  });

  const { values } = value.json as Found;
  const readings = documents.map((document): Reading => ({ document, statements: values.filter((found) => findDocument(documents, found.document) === document).flatMap((found) => toStatement(document, found, record.model) ?? []) }));
  return Promise.all(readings.filter(({ statements }) => statements.length > 0).map(async ({ document, statements }) => ({ document, statements: await checkValues(document, statements, models) })));
}

/** The value has to be inside the quoted line. The same number elsewhere proves nothing. */
function toStatement(document: CaseDocument, { fact, value, quote }: Found['values'][number], model: string): Statement | null {
  const key = fact as FactKey;
  const line = groundQuote(document, quote);
  const grounded = line && groundValue(document, key, value);
  if (line?.start === undefined || line.end === undefined || grounded?.source.start === undefined) return null;
  const isInside = grounded.source.start >= line.start && grounded.source.start < line.end;
  return isInside ? { key, value: grounded.value, sources: [grounded.source], confidence: null, method: 'language_model', model } : null;
}
