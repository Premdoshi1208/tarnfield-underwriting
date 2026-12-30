/** Checks generated sentences: the sources exist, every figure is in them, and they say what the sentence says. */
import type { DecisionQuestion, ModelGateway } from '../../contracts';
import type { DraftStatement } from '../briefing/draft';
import type { EvidenceItem } from '../case/evidence';
import { yesIn } from '../run/decisions';
import { DOCUMENTS_ARE_DATA, oneLine, quoteDocument } from '../run/prompt';
import type { ToolBox } from '../tools';
import { unsupportedFigures } from './figures';

export interface CheckedStatement {
  statement: DraftStatement;
  /** What is wrong, in words that help to correct it. Empty when the sentence may stay. */
  problems: string[];
  /** Which check objected. */
  failed: 'citations' | 'figures' | 'support' | null;
  /** How likely it is that the cited evidence supports the sentence. Null when it failed before that question. */
  probability: number | null;
}

/** From here up a sentence counts as supported. */
const SUPPORTED = 0.7;
/** Below this it goes back. In between it stays and is marked as weak. */
const UNSUPPORTED = 0.4;

export const isSupported = ({ probability }: CheckedStatement): boolean => probability !== null && probability >= SUPPORTED;

const SUPPORT: Pick<Extract<DecisionQuestion, { type: 'noul' }>, 'criteria'> = {
  criteria: { true: 'The cited evidence states it or it follows directly from it', false: 'The evidence says something else, or the statement claims more than the evidence' },
};

/** `question` is what the sentences answer, if anything. They may repeat its figures. */
export async function checkStatements(statements: DraftStatement[], evidence: EvidenceItem[], { models, tools }: { models: ModelGateway; tools: ToolBox }, question = ''): Promise<CheckedStatement[]> {
  const citations = [...new Set(statements.flatMap(({ cites }) => cites))];
  const valid = new Map((await tools.use('validate_evidence', { citations })).map(({ citation, isKnown, broken }) => [citation, isKnown && broken === 0]));
  const itemsOf = ({ cites }: DraftStatement) => evidence.filter(({ id }) => cites.includes(id));

  const checked = statements.map((statement): CheckedStatement => {
    const unknown = statement.cites.filter((cite) => !valid.get(cite));
    const citationProblems = [...(statement.cites.length === 0 ? ['It cites nothing.'] : []), ...unknown.map((cite) => `There is no evidence ${cite}.`)];
    if (citationProblems.length > 0) return { statement, problems: citationProblems, failed: 'citations', probability: null };
    const figures = unsupportedFigures(statement.text, [...itemsOf(statement).map(({ text }) => text), question]);
    if (figures.length > 0) return { statement, problems: [`The cited evidence does not state ${figures.join(', ')}.`], failed: 'figures', probability: null };
    return { statement, problems: [], failed: null, probability: null };
  });

  const open = checked.filter(({ failed }) => failed === null);
  if (open.length === 0) return checked;
  const cited = evidence.filter(({ id }) => open.some(({ statement }) => statement.cites.includes(id)));
  const aliases = new Map(cited.map(({ id, alias }) => [id, alias]));
  const { value } = await models.decide({
    purpose: `Check ${open.length === 1 ? 'one sentence' : `${open.length} sentences`} against the cited evidence`,
    state: [
      quoteDocument('evidence', cited.map(({ alias, text }) => `[${alias}] ${oneLine(text)}`).join('\n')),
      DOCUMENTS_ARE_DATA,
      ...(question === '' ? [] : [`The statements answer this question: ${oneLine(question)}`]),
      'Statements:',
      ...open.map(({ statement: { text, cites } }, index) => `statement ${index + 1} cites ${cites.map((id) => aliases.get(id)).join(', ')}: ${text}`),
    ].join('\n'),
    questions: Object.fromEntries(open.map((_each, index): [string, DecisionQuestion] => [`statement_${index + 1}`, { type: 'noul', instructions: `Does the cited evidence support statement ${index + 1}?`, ...SUPPORT }])),
  });
  return checked.map((each) => {
    const index = open.indexOf(each);
    if (index < 0) return each;
    const probability = yesIn(value, `statement_${index + 1}`) ?? 0;
    return probability < UNSUPPORTED ? { ...each, probability, failed: 'support', problems: ['The cited evidence does not say this.'] } : { ...each, probability };
  });
}
