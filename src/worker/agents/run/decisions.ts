/** Reading answers of the decision model. */
import type { DecisionAnswer } from '../../contracts';

type Choice = Extract<DecisionAnswer, { type: 'choice' }>;

/** How likely the chosen option is. The model's "confidence" is something else: how far it is ahead of the other options. */
export const probabilityOf = ({ choice, probabilities, confidence }: Choice): number => probabilities[choice] ?? confidence;

export const choiceIn = (answers: Record<string, DecisionAnswer>, id: string): { choice: string; probability: number; probabilities: Record<string, number> } | null => {
  const answer = answers[id];
  return answer?.type === 'choice' ? { choice: answer.choice, probability: probabilityOf(answer), probabilities: answer.probabilities } : null;
};

/** Probability of "yes". Null when the question was not asked. */
export const yesIn = (answers: Record<string, DecisionAnswer>, id: string): number | null => {
  const answer = answers[id];
  return answer?.type === 'noul' ? answer.probability : null;
};
