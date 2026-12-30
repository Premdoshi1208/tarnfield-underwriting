/** Puts a request to the broker together. A person reads it, changes it and sends it. */
import { plural } from '../../../shared/format';
import type { Tool, ToolTypes } from './tool';

const SIGNATURE = 'Tarnfield Commercial Insurance, Underwriting Operations';

const TEXT = { type: 'string', maxLength: 1_200 };

const draftBrokerResponse: Tool<ToolTypes['draft_broker_response']['input'], ToolTypes['draft_broker_response']['output']> = {
  description: 'Writes a draft of a message to the broker. It is not sent.',
  effect: 'draft',
  allowedFor: ['broker'],
  input: {
    type: 'object',
    properties: { contact: TEXT, subject: TEXT, intro: TEXT, items: { type: 'array', items: TEXT, minItems: 1, maxItems: 40 }, closing: TEXT },
    required: ['contact', 'subject', 'intro', 'items', 'closing'],
    additionalProperties: false,
  },
  run: ({ contact, subject, intro, items, closing }) => ({
    subject,
    body: [`Hi ${contact},`, intro, items.map((item, index) => `${index + 1}. ${item}`).join('\n'), closing, `Kind regards,\n${SIGNATURE}`].join('\n\n'),
  }),
  answer: ({ subject, body }) => `${subject}\n\n${body}`,
  describe: ({ items }) => plural(items.length, 'item'),
  summarize: ({ subject }) => `draft "${subject}"`,
};

export const brokerTools = { draft_broker_response: draftBrokerResponse };
