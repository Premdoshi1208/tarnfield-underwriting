/**
 * A second opinion on every value. The extraction model rates a whole group of
 * answers with one number, so another model is asked about each value by itself.
 */
import type { DecisionQuestion, ModelGateway } from '../../contracts';
import type { CaseDocument } from '../case/case-documents';
import { shorten } from '../run/prompt';
import { FACTS } from './fact-catalog';
import type { Statement } from './statement';
import { displayValue, REJECTED_BELOW } from './statement';

/** The model accepts 64 questions at a time. */
const QUESTIONS_PER_CALL = 60;
const VALUE_LENGTH = 90;

export async function checkValues(document: CaseDocument, statements: Statement[], models: ModelGateway, state = document.parsed.text): Promise<Statement[]> {
  try {
    return await checkBatch(document, statements, models, state);
  } catch (error) {
    const fromModel = statements.filter(({ method }) => method !== 'form_layout');
    if (fromModel.length === 0 || fromModel.length === statements.length) throw error;
    const checked = await checkBatch(document, fromModel, models, state);
    const byLayout = statements.filter(({ method }) => method === 'form_layout').map((s): Statement => ({ ...s, confidence: 0.9 }));
    return [...checked, ...byLayout];
  }
}

async function checkBatch(document: CaseDocument, statements: Statement[], models: ModelGateway, state: string): Promise<Statement[]> {
  const batches: Statement[][] = [];
  for (let start = 0; start < statements.length; start += QUESTIONS_PER_CALL) batches.push(statements.slice(start, start + QUESTIONS_PER_CALL));
  const checked = await Promise.all(batches.map(async (batch) => {
    const questions = Object.fromEntries(batch.map((statement, index): [string, DecisionQuestion] => [`q${index}`, { type: 'noul', instructions: questionAbout(statement) }]));
    const { value: answers } = await models.decide({ purpose: `Check the values read from ${document.record.filename}`, state, questions });
    return batch.map((statement, index): Statement => {
      const answer = answers[`q${index}`];
      return { ...statement, confidence: answer?.type === 'noul' ? answer.probability : null };
    });
  }));
  return checked.flat().filter(({ confidence, isConfirmed }) => confidence === null || isConfirmed || confidence >= REJECTED_BELOW);
}

const questionAbout = ({ key, value, part }: Statement): string => `Does the document state that the ${(part ?? FACTS[key].label).toLowerCase()} is "${shorten(displayValue(key, value), VALUE_LENGTH)}"?`;
