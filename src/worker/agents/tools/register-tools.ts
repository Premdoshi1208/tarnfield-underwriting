/** Tools that look outside the submission: other submissions and existing policies. */
import { plural } from '../../../shared/format';
import type { Tool, ToolEnvironment, ToolTypes } from './tool';
import { ToolInputError } from './tool';

type RegisterTool<Name extends keyof ToolTypes> = Tool<ToolTypes[Name]['input'], ToolTypes[Name]['output']>;

const NAME = { type: 'string', minLength: 2, maxLength: 200 };

function registersOf({ registers }: ToolEnvironment): NonNullable<ToolEnvironment['registers']> {
  if (!registers) throw new ToolInputError('Other submissions and policies cannot be looked up here.');
  return registers;
}

const findSimilarSubmissions: RegisterTool<'find_similar_submissions'> = {
  description: 'Looks for other submissions of the same insured, by name, addresses and identical files.',
  effect: 'read',
  allowedFor: ['intake', 'reconciliation'],
  input: { type: 'object', properties: { insured: NAME, addresses: { type: 'array', items: { type: 'string' }, maxItems: 200 }, effective_date: { type: 'string' } }, required: ['insured'], additionalProperties: false },
  run: ({ insured, addresses = [], effective_date: effectiveDate = null }, environment) => registersOf(environment).findSimilar({
    insured, addresses, effectiveDate,
    // Emails are never identical, so their hashes say nothing.
    docHashes: environment.documents.filter(({ record }) => record.kind !== 'email').map(({ record }) => record.sha256),
  }),
  answer: (candidates) => (candidates.length === 0 ? 'No similar submission.' : candidates.map(({ submissionId, insured, broker }) => `${submissionId}: ${insured}, from ${broker}`).join('\n')),
  describe: ({ insured, addresses }) => `${insured}${addresses?.length ? ` with ${plural(addresses.length, 'address', 'addresses')}` : ''}`,
  summarize: (candidates) => (candidates.length === 0 ? 'no similar submission' : candidates.map(({ submissionId, broker }) => `${submissionId} from ${broker}`).join('; ')),
};

const NO_ANSWER = 'The policy system did not answer';

const lookupExistingPolicy: RegisterTool<'lookup_existing_policy'> = {
  description: 'Looks up policies that Tarnfield already has with the insured.',
  effect: 'read',
  allowedFor: ['intake', 'reconciliation'],
  input: { type: 'object', properties: { insured: NAME, address: { type: 'string' } }, required: ['insured'], additionalProperties: false },
  run: ({ insured, address = null }, environment) => registersOf(environment).lookupPolicy({ insured, address }),
  answer: (matches) => (matches === null ? `${NO_ANSWER}.` : matches.length === 0 ? 'No existing policy.' : matches.map(({ insured, status, summary }) => `${insured}, ${status}: ${summary}`).join('\n')),
  describe: ({ insured }) => insured,
  summarize: (matches) => (matches === null ? NO_ANSWER : matches.length === 0 ? 'no existing policy' : matches.map(({ insured, status }) => `${insured}, ${status}`).join('; ')),
};

export const registerTools = { find_similar_submissions: findSimilarSubmissions, lookup_existing_policy: lookupExistingPolicy };
