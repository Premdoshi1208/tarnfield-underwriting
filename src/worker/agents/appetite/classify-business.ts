/** Chooses the class of business, because several rules only apply to some classes. */
import type { BusinessClassification } from '../../../shared/domain';
import { BUSINESS_CLASSES } from '../../../shared/guide';
import type { CaseFile, ModelGateway } from '../../contracts';
import type { CaseDocument } from '../case/case-documents';
import { describeOperations } from '../case/operations';
import { choiceIn } from '../run/decisions';

/** A class with a lower probability is ruled out. */
const POSSIBLE_ABOVE = 0.1;

export async function classifyBusiness(file: CaseFile, documents: CaseDocument[], models: ModelGateway): Promise<BusinessClassification | null> {
  const { value: answers, record } = await models.decide({
    purpose: 'Classify the business',
    state: describeOperations(file, documents),
    questions: { business: { type: 'choice', instructions: 'What is the main business of this company?', criteria: { ...BUSINESS_CLASSES } } },
  });
  const answer = choiceIn(answers, 'business');
  if (!answer) return null;
  const alternatives = Object.entries(answer.probabilities)
    .filter(([value, probability]) => value !== answer.choice && probability > POSSIBLE_ABOVE)
    .sort(([, a], [, b]) => b - a)
    .map(([value, probability]) => ({ value, probability }));
  return { value: answer.choice, label: BUSINESS_CLASSES[answer.choice as keyof typeof BUSINESS_CLASSES], probability: answer.probability, alternatives, model: record.model };
}
