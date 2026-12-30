/** Tools that read the appetite guide and the authority limits. */
import { formatMoney } from '../../../shared/format';
import { AUTHORITY, ROLE_LABEL } from '../../../shared/people';
import { oneLine, shorten } from '../run/prompt';
import type { Nothing, Tool, ToolTypes } from './tool';
import { NO_INPUT } from './tool';

const RULES_SHOWN = 4;
const RULE_LENGTH = 320;

const searchAppetiteGuide: Tool<ToolTypes['search_appetite_guide']['input'], ToolTypes['search_appetite_guide']['output']> = {
  description: "Searches Tarnfield's appetite guide by meaning and by keyword. Use a short phrase about one topic.",
  effect: 'read',
  allowedFor: ['appetite', 'questions'],
  input: { type: 'object', properties: { query: { type: 'string', minLength: 2, maxLength: 200 } }, required: ['query'], additionalProperties: false },
  run: async ({ query }, { guide, searchGuide }) => (await searchGuide(query)).hits.slice(0, RULES_SHOWN).flatMap(({ ruleId, score }) => {
    const rule = guide.rules.find((candidate) => candidate.id === ruleId);
    return rule ? [{ rule, score }] : [];
  }),
  answer: (hits) => (hits.length === 0 ? 'The guide has no rule about this.' : hits.map(({ rule }) => `${rule.id} ${rule.title}: ${shorten(oneLine(rule.text), RULE_LENGTH)}`).join('\n')),
  describe: ({ query }) => `"${query}"`,
  summarize: (hits) => (hits.length === 0 ? 'no rule found' : hits.map(({ rule }) => rule.id).join(', ')),
};

const retrieveAuthorityLimits: Tool<Nothing, ToolTypes['retrieve_authority_limits']['output']> = {
  description: 'Shows who may decide up to which total insured value, and which rules need a senior underwriter.',
  effect: 'read',
  allowedFor: ['appetite'],
  input: NO_INPUT,
  run: (_input, { guide }) => ({
    limits: (['underwriter', 'senior_underwriter'] as const).map((role) => ({ role: ROLE_LABEL[role], limit: AUTHORITY[role] })),
    referring: guide.rules.filter((rule) => rule.authority === 'senior_underwriter'),
  }),
  answer: ({ limits, referring }) => `${limits.map(({ role, limit }) => `${role}: up to ${formatMoney(limit)}.`).join(' ')} A senior underwriter also decides when one of these rules applies: ${referring.map(({ id, title }) => `${id} ${title}`).join('; ')}.`,
  describe: () => '',
  summarize: ({ limits, referring }) => `${limits.map(({ role, limit }) => `${role} up to ${formatMoney(limit)}`).join(', ')}, ${referring.length} rules for a senior underwriter`,
};

export const guideTools = { search_appetite_guide: searchAppetiteGuide, retrieve_authority_limits: retrieveAuthorityLimits };
