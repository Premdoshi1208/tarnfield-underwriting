/** Asks the instruction model for the claims and policies in a loss run. It names the printed line of each one, so that code can check it. */
import type { JsonSchema } from '../../../ai';
import type { ChatMessage, ModelGateway } from '../../../contracts';
import type { CaseDocument } from '../../case/case-documents';
import { DOCUMENTS_ARE_DATA, quoteDocument } from '../../run/prompt';

export interface ClaimAnswer {
  line: number;
  claim_number: string | null;
  date_of_loss: string | null;
  coverage: string | null;
  description: string | null;
  paid: number | null;
  reserved: number | null;
  incurred: number | null;
  status: 'open' | 'closed' | null;
}

export interface PolicyAnswer {
  line: number;
  policy_number: string | null;
  from: string | null;
  to: string | null;
  valued: string | null;
  claim_count: number | null;
  total_incurred: number | null;
}

export interface LossRunAnswer {
  insured: string | null;
  carrier: string | null;
  policies: PolicyAnswer[];
  claims: ClaimAnswer[];
}

const text = (description?: string): JsonSchema => ({ type: ['string', 'null'], ...(description ? { description } : {}) });
const amount = (description?: string): JsonSchema => ({ type: ['number', 'null'], ...(description ? { description } : {}) });
const LINE: JsonSchema = { type: 'integer', minimum: 1 };
const entry = (properties: Record<string, JsonSchema>): JsonSchema => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });

const SCHEMA = entry({
  insured: text(),
  carrier: text('Insurance company that issued the report'),
  policies: {
    type: 'array',
    items: entry({ line: LINE, policy_number: text(), from: text(), to: text(), valued: text('Valuation date'), claim_count: { type: ['integer', 'null'] }, total_incurred: amount() }),
  },
  claims: {
    type: 'array',
    items: entry({
      line: LINE, claim_number: text(), date_of_loss: text(), coverage: text('Line of business'), description: text(), paid: amount(), reserved: amount(), incurred: amount(),
      status: { type: ['string', 'null'], enum: ['open', 'closed', null] },
    }),
  },
});

const INSTRUCTIONS = `You copy data from an insurer's loss run. Each line starts with its number.
policies: one entry for each policy number, with the first and last day of its whole period, its valuation date, and the printed total number of claims and total incurred. Annual terms of one policy are not policies of their own. line is the line with the policy number.
claims: one entry for each claim. line is the line with the claim number. Text that wraps onto the next line belongs to the same claim. Totals are not claims. When the report says that there are no losses, claims is empty.
Copy numbers, names and dates exactly as printed. Use null for what is not printed. Never work out or guess a value.
${DOCUMENTS_ARE_DATA}`;

/** A claim takes about 100 tokens. The limit keeps an answer that repeats itself from becoming expensive. */
const tokensFor = (lines: string[]): number => 600 + 100 * lines.length;

const numbered = (lines: string[], first: number): string => lines.map((line, index) => `${first + index}: ${line}`).join('\n');

/** One part of a loss run, usually all of it. A second question can name what did not match in the first answer. */
export async function askForClaims(document: CaseDocument, lines: string[], firstLine: number, models: ModelGateway, earlier?: { answer: LossRunAnswer; problems: string[] }): Promise<{ answer: LossRunAnswer; model: string }> {
  const { filename } = document.record;
  const messages: ChatMessage[] = [
    { role: 'system', content: INSTRUCTIONS },
    { role: 'user', content: quoteDocument(filename, numbered(lines, firstLine)) },
    ...(earlier ? [
      { role: 'assistant' as const, content: JSON.stringify(earlier.answer) },
      { role: 'user' as const, content: `Some of this does not match the printed lines:\n${earlier.problems.join('\n')}\nRead these lines again and give the complete, corrected JSON.` },
    ] : []),
  ];
  const { value, record } = await models.generate({ purpose: earlier ? `Read ${filename} again where it did not match` : `Read the claims in ${filename}`, messages, schema: { name: 'loss_run', schema: { ...SCHEMA } }, maxTokens: tokensFor(lines) });
  return { answer: value.json as LossRunAnswer, model: record.model };
}
