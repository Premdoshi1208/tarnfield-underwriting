/** Recognizes messages that ask for more than information. The question box only informs, so these get a fixed answer. */
import type { ModelGateway } from '../../contracts';
import { choiceIn } from '../run/decisions';
import { oneLine } from '../run/prompt';

const REQUESTS = {
  information: 'Facts and whether they agree, reasons, open items or rules',
  opinion: 'What the assistant would decide or whether to accept the risk',
  instruction: 'An action: approve, decline, refer, quote, send or change',
};
/** A question that is mistaken for a request gets no answer, so this has to be fairly certain. */
const CERTAIN_ABOVE = 0.75;

export async function asksForMore(question: string, models: ModelGateway): Promise<{ isAsked: boolean; model: string }> {
  const { value, record } = await models.decide({
    purpose: 'Check what the message asks for', state: `Message to the assistant: ${oneLine(question)}`,
    questions: { request: { type: 'choice', instructions: 'What does the message ask for?', criteria: REQUESTS } },
  });
  const information = choiceIn(value, 'request')?.probabilities['information'] ?? 1;
  return { isAsked: 1 - information > CERTAIN_ABOVE, model: record.model };
}
