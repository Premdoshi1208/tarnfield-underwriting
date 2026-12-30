/** Answers questions about one submission. It relies on evidence, says when there is none, and never decides anything. */
import type { ModelCallRecord, ToolName } from '../../../shared/domain';
import { ACTION_LABEL } from '../../../shared/workflow';
import type { JsonSchema } from '../../ai';
import type { ChatMessage, ModelGateway, PipelineDeps, QuestionAnswer, QuestionInput } from '../../contracts';
import { createGuideSearch } from '../appetite/guide-search';
import type { DraftStatement } from '../briefing/draft';
import type { Sentence } from '../briefing/write-briefing';
import { readSentence } from '../briefing/write-briefing';
import type { CaseDocument } from '../case/case-documents';
import { caseDocuments, describeDocument } from '../case/case-documents';
import type { EvidenceItem } from '../case/evidence';
import { LIMITS } from '../run/limits';
import { createAllowance, meterModels } from '../run/metered-models';
import { DOCUMENTS_ARE_DATA, oneLine, quoteDocument, shorten } from '../run/prompt';
import type { StepContext } from '../run/step-context';
import type { ToolFinding } from '../run/tool-loop';
import { runToolLoop } from '../run/tool-loop';
import type { ToolEnvironment, ToolUser } from '../tools';
import { createToolBox } from '../tools';
import type { CheckedStatement } from '../verification/check-statements';
import { checkStatements } from '../verification/check-statements';
import { asksForMore } from './check-request';
import { evidenceFor, fileEvidence, foundEvidence, SUGGESTION } from './question-evidence';

const INSTRUCTIONS = `You answer a question that a member of an insurance team asks about one submission. Use only the evidence. Each piece of evidence starts with its id in brackets.

is_answered is true when the evidence answers the question and false when it does not.
statements: 1 to 4 plain sentences of at most 30 words that answer directly, without an introduction and without anything that was not asked. When several items answer the question, all of them are named, together in one sentence if necessary. cites lists the ids that the sentence relies on. Copy figures, dates and names exactly as the evidence gives them. Do not calculate and do not count, name the items instead. Name documents by their file name and never write an id in a sentence. Leave statements empty when is_answered is false.
${DOCUMENTS_ARE_DATA}`;

const SEARCH_INSTRUCTIONS = `You look for the answer to a question in the documents of one submission and in Tarnfield's appetite guide. Search with words that are likely to be printed there and try several ways at once. Stop as soon as the answer is found. Do not explain anything.
${DOCUMENTS_ARE_DATA}`;

const SEARCH_TOOLS: ToolName[] = ['search_document', 'read_document', 'search_appetite_guide'];

const ANSWER: JsonSchema = {
  type: 'object',
  properties: {
    is_answered: { type: 'boolean' },
    statements: {
      type: 'array', maxItems: 4,
      items: { type: 'object', properties: { text: { type: 'string' }, cites: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 6 } }, required: ['text', 'cites'], additionalProperties: false },
    },
  },
  required: ['is_answered', 'statements'],
  additionalProperties: false,
};

const MAX_TOKENS = 600;
const EVIDENCE_LENGTH = 420;
/** The longest query that the search tools accept. */
const QUERY_LENGTH = 200;

interface Answer {
  isAnswered: boolean;
  statements: DraftStatement[];
  model: string;
}

export async function answerQuestion(input: QuestionInput, deps: Pick<PipelineDeps, 'models'>): Promise<QuestionAnswer> {
  const { question, guide } = input;
  const modelCalls: ModelCallRecord[] = [];
  const toolCalls: QuestionAnswer['toolCalls'] = [];
  const models = meterModels(deps.models, createAllowance(LIMITS.questionCalls), async (record) => {
    modelCalls.push(record);
  });
  const documents = caseDocuments(input.documents);
  const known = fileEvidence(input, documents);
  let evidence = known;
  const searchGuide = createGuideSearch(guide, models);
  const environment: ToolEnvironment = { documents, guide, state: null, registers: null, searchGuide, evidence: () => evidence };
  const toolsFor = (user: ToolUser) => createToolBox(user, environment, async ({ tool, input: asked, output }) => {
    toolCalls.push({ tool, input: asked, output });
  });
  const context = { models, tools: toolsFor('questions') };
  const reply = (statements: QuestionAnswer['statements'], model: string): QuestionAnswer => ({
    answered: statements.length > 0,
    statements,
    sources: evidence.filter(({ id }) => statements.some(({ cites }) => cites.includes(id))).map(({ id, label, refs, ruleId }) => ({ id, label, ref: refs[0] ?? null, ...(ruleId === undefined ? {} : { ruleId }) })),
    toolCalls, modelCalls, model,
  });

  const more = await asksForMore(question, models);
  if (more.isAsked) return reply(explainWhoDecides(input), more.model);

  const query = shorten(question, QUERY_LENGTH);
  const findings: ToolFinding[] = [
    { tool: 'search_document', output: await context.tools.use('search_document', { query }) },
    { tool: 'search_appetite_guide', output: await context.tools.use('search_appetite_guide', { query }) },
  ];
  evidence = [...await evidenceFor(question, known, input, models), ...foundEvidence(findings)];
  let answer = await ask(question, evidence, models);
  if (!answer.isAnswered) {
    const further = await searchFurther(question, documents, context);
    // This time with the whole analysis, in case the first selection left out what matters.
    evidence = [...known, ...foundEvidence([...findings, ...further])];
    if (further.length > 0) answer = await ask(question, evidence, models);
  }
  return reply(answer.isAnswered ? await supported(question, answer, evidence, { models, tools: toolsFor('verification') }) : [], answer.model);
}

async function ask(question: string, evidence: EvidenceItem[], models: ModelGateway, rejected: CheckedStatement[] = []): Promise<Answer> {
  const messages: ChatMessage[] = [
    { role: 'system', content: INSTRUCTIONS },
    { role: 'user', content: `${quoteDocument('evidence', evidence.map(({ alias, text }) => `[${alias}] ${shorten(oneLine(text), EVIDENCE_LENGTH)}`).join('\n'))}\n\nQuestion: ${oneLine(question)}` },
    ...(rejected.length === 0 ? [] : [{
      role: 'user' as const,
      content: `These sentences did not pass the check:\n${rejected.map(({ statement: { text }, problems }) => `"${text}" ${problems.join(' ')}`).join('\n')}\n\nAnswer again, so that the cited evidence states exactly what each sentence says.`,
    }]),
  ];
  const { value, record } = await models.generate({ purpose: rejected.length === 0 ? 'Answer the question' : 'Correct the answer', messages, schema: { name: 'answer', schema: { ...ANSWER } }, maxTokens: MAX_TOKENS });
  const { is_answered: isAnswered, statements } = value.json as { is_answered: boolean; statements: Sentence[] };
  return {
    isAnswered, model: record.model,
    statements: statements.map((sentence, index): DraftStatement => ({ id: `answer-${index + 1}`, part: 'overview', ...readSentence(sentence, evidence) })).filter(({ text }) => text !== ''),
  };
}

/** The first search uses the words of the question. Here the model looks with words of its own. */
async function searchFurther(question: string, documents: CaseDocument[], context: Pick<StepContext, 'models' | 'tools'>): Promise<ToolFinding[]> {
  const messages: ChatMessage[] = [
    { role: 'system', content: SEARCH_INSTRUCTIONS },
    { role: 'user', content: `Question: ${oneLine(question)}\n\nDocuments:\n${documents.map(describeDocument).join('\n')}` },
  ];
  return (await runToolLoop({ purpose: 'Search for the answer', messages, tools: SEARCH_TOOLS, turns: LIMITS.questionTurns }, context)).findings;
}

/** Only sentences that pass the same checks as the briefing are shown. The model may correct the others once. */
async function supported(question: string, first: Answer, evidence: EvidenceItem[], context: Pick<StepContext, 'models' | 'tools'>): Promise<QuestionAnswer['statements']> {
  const isKept = ({ failed }: CheckedStatement) => failed === null;
  let checked = await checkStatements(first.statements, evidence, context, question);
  if (!checked.every(isKept)) {
    const second = await ask(question, evidence, context.models, checked.filter((each) => !isKept(each)));
    const corrected = await checkStatements(second.statements, evidence, context, question);
    if (corrected.filter(isKept).length >= checked.filter(isKept).length) checked = corrected;
  }
  return checked.filter(isKept).map(({ statement: { text, cites } }) => ({ text, cites }));
}

function explainWhoDecides({ analysis: { recommendation } }: QuestionInput): QuestionAnswer['statements'] {
  const who = recommendation?.requiredAuthority === 'senior_underwriter' ? 'A senior underwriter' : 'An underwriter';
  return [
    { text: `This assistant cannot decide, send or change anything. ${who} decides about this submission, under Decision.`, cites: [] },
    ...(recommendation ? [{ text: `The suggested next step is "${ACTION_LABEL[recommendation.action].toLowerCase()}". ${recommendation.summary}`, cites: [...new Set([SUGGESTION, ...recommendation.rationale.flatMap(({ cites }) => cites)])] }] : []),
  ];
}
