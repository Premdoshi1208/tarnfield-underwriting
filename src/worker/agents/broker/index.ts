/** Agent 6: asks the broker for what is still open. The message is a draft that a person reads and sends. */
import type { Issue } from '../../../shared/domain';
import { plural } from '../../../shared/format';
import type { JsonSchema } from '../../ai';
import type { ChatMessage, ModelGateway } from '../../contracts';
import { oneLine } from '../run/prompt';
import type { RequestDraft } from './draft';

const INSTRUCTIONS = `You write an email from the underwriting operations team of an insurer to the insurance broker who sent in a submission. It asks for what is still open.

subject: names the insured and says that information is needed.
intro: one or two friendly sentences that thank for the submission and say that a few points are open. No greeting.
items: one entry for each request, in the same order. Say exactly what to send or to confirm, in one or two sentences. Keep every figure, date, name and document of the request.
closing: one sentence on what happens once the answers are here. No signature.

Write plainly and politely, and only about the requests. The broker must not learn how the insurer judges the file, which rules or limits it has or who decides. Do not promise a quote, a price or coverage.`;

const TEXT: JsonSchema = { type: 'string', minLength: 8, maxLength: 900 };
const MAX_TOKENS = 1_600;

const schemaFor = (count: number): JsonSchema => ({
  type: 'object',
  properties: { subject: { ...TEXT, maxLength: 160 }, intro: TEXT, items: { type: 'array', items: TEXT, minItems: count, maxItems: count }, closing: TEXT },
  required: ['subject', 'intro', 'items', 'closing'],
  additionalProperties: false,
});

export const askable = (issues: Issue[]): Array<Issue & { brokerAsk: string }> =>
  issues.filter((issue): issue is Issue & { brokerAsk: string } => issue.status === 'open' && issue.brokerAsk !== null);

interface Earlier {
  draft: RequestDraft;
  problems: string[];
}

/** The request in the words of the checks, for the given places of a draft or for all of it. */
export function inPlainWords(insured: string, asks: Array<Issue & { brokerAsk: string }>, draft?: RequestDraft, places?: ReadonlySet<string>): RequestDraft {
  const isPlain = (place: string) => !draft || !places || places.has('all') || places.has(place);
  return {
    ...(draft && !isPlain('frame') ? draft : {
      subject: `Information needed for ${insured}`,
      intro: `Thank you for sending us the submission for ${insured.replace(/\.$/, '')}. ${asks.length === 1 ? 'One point is' : 'A few points are'} still open.`,
      closing: 'We will go on with the submission as soon as we have your answer.',
    }),
    items: asks.map(({ id, brokerAsk }, index) => ({ issueId: id, ask: oneLine(brokerAsk), text: isPlain(id) ? oneLine(brokerAsk) : draft!.items[index]!.text })),
  };
}

/** With an earlier draft, only what did not pass the check is written anew. */
export async function writeRequest(insured: string, issues: Issue[], models: ModelGateway, earlier?: Earlier): Promise<RequestDraft> {
  const asks = askable(issues);
  const messages: ChatMessage[] = [
    { role: 'system', content: INSTRUCTIONS },
    { role: 'user', content: `Insured: ${insured}\nRequests:\n${asks.map(({ brokerAsk }, index) => `${index + 1}. ${oneLine(brokerAsk)}`).join('\n')}` },
  ];
  if (earlier) {
    const { subject, intro, items, closing } = earlier.draft;
    messages.push(
      { role: 'assistant', content: JSON.stringify({ subject, intro, items: items.map(({ text }) => text), closing }) },
      { role: 'user', content: `This email cannot be sent as it is:\n${earlier.problems.join('\n')}\nGive the complete, corrected email.` },
    );
  }
  const { value } = await models.generate({
    purpose: earlier ? 'Correct the request to the broker' : `Write a request to the broker about ${plural(asks.length, 'item')}`,
    messages, schema: { name: 'email', schema: { ...schemaFor(asks.length) } }, maxTokens: MAX_TOKENS,
  });
  const { subject, intro, items, closing } = value.json as { subject: string; intro: string; items: string[]; closing: string };
  return { subject: oneLine(subject), intro: oneLine(intro), closing: oneLine(closing), items: asks.map(({ id, brokerAsk }, index) => ({ issueId: id, ask: oneLine(brokerAsk), text: withoutNumber(items[index]!) })) };
}

/** The numbers are added when the message is put together. */
const withoutNumber = (item: string): string => oneLine(item).replace(/^\d+[.)]\s+/, '');

const TITLE = /^(?:mr|mrs|ms|dr|prof)\.?\s+/i;

/** "Marisol" for "Marisol Vega" */
export const firstNameOf = (contact: string): string => contact.trim().replace(TITLE, '').split(/\s+/)[0] || 'there';
