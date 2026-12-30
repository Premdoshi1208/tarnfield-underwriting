/** Requests to the instruction model and the reading of its answers. */
import type { ChatMessage, ModelGateway, ToolCall } from '../contracts';
import { UnusableAnswer } from './errors';
import type { ModelCall } from './inference';
import type { JsonSchema } from './json-schema';
import { schemaErrors } from './json-schema';
import { INSTRUCTION_MODEL } from './models';
import { readToolCalls } from './tool-calls';

export type GenerateInput = Parameters<ModelGateway['generate']>[0];

export interface Generated {
  text: string;
  json: unknown;
  toolCalls: ToolCall[];
  /** Why the answer cannot be used as it is. The model gets one chance to correct it. */
  problem: string | null;
  /** The answer has no end. Usually the model repeated itself until it ran into the limit. */
  isCutOff: boolean;
}

const TIMEOUT_MS = 60_000;
const PROBLEMS_SHOWN = 6;

/** Output that has to fit a schema can get stuck in endless blank lines. These texts never occur in useful JSON and end it at once. */
const BLANK_LINES = ['\n\n\n', '\n \n \n', '\n  \n  \n', '\n    \n    \n'];

/** Blanks for layout make up almost half of an indented answer, and every one takes time and allowance. */
const ON_ONE_LINE = 'Write the JSON on a single line, without line breaks and without spaces for layout.';

/** With `isGuided` the provider only lets the model write what fits the schema. Our own check of the answer does not depend on it. */
export function generationCall({ purpose, messages, schema, tools, maxTokens, temperature = 0 }: GenerateInput, { isGuided } = { isGuided: true }): ModelCall<Generated> {
  const earlierCalls = messages.reduce((count, message) => count + ('toolCalls' in message ? message.toolCalls.length : 0), 0);
  return {
    model: INSTRUCTION_MODEL,
    task: 'generate',
    purpose,
    timeoutMs: TIMEOUT_MS,
    input: {
      messages: (schema ? askingForOneLine(messages) : messages).map(toProviderMessage),
      max_completion_tokens: maxTokens,
      temperature,
      chat_template_kwargs: { enable_thinking: false },
      ...(schema && isGuided ? { response_format: { type: 'json_schema', json_schema: { name: schema.name, schema: schema.schema, strict: true } } } : {}),
      ...(tools && tools.length > 0 ? { tools: tools.map(({ name, description, parameters }) => ({ type: 'function', function: { name, description, parameters } })) } : {}),
    },
    ...(schema ? { safeguards: { stop: BLANK_LINES } } : {}),
    read: (output) => readGenerated(output, schema?.schema, earlierCalls),
  };
}

const askingForOneLine = (messages: ChatMessage[]): ChatMessage[] => messages.map((message, index) => (index === 0 && message.role === 'system' ? { ...message, content: `${message.content}\n${ON_ONE_LINE}` } : message));

function toProviderMessage(message: ChatMessage): Record<string, unknown> {
  if (message.role === 'tool') return { role: 'tool', tool_call_id: message.toolCallId, name: message.name, content: message.content };
  if (!('toolCalls' in message)) return { role: message.role, content: message.content };
  return {
    role: 'assistant',
    content: message.content ?? '',
    tool_calls: message.toolCalls.map(({ id, name, args }) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } })),
  };
}

function readGenerated(output: unknown, schema: JsonSchema | undefined, earlierCalls: number): Generated {
  const choice = (output as { choices?: Array<{ message?: { content?: unknown; tool_calls?: unknown }; finish_reason?: unknown }> } | null)?.choices?.[0];
  if (!choice?.message) throw new UnusableAnswer('The answer has no message.');
  const { content, tool_calls: rawCalls } = choice.message;
  const text = typeof content === 'string' ? content : '';
  try {
    const toolCalls = readToolCalls(rawCalls, earlierCalls);
    if (!schema || toolCalls.length > 0) return { text, json: null, toolCalls, problem: null, isCutOff: false };
  } catch (error) {
    return { text, json: null, toolCalls: [], problem: (error as Error).message, isCutOff: false };
  }
  const json = parseJson(text);
  if (json === undefined) return { text, json: null, toolCalls: [], problem: 'The answer is not complete JSON.', isCutOff: true };
  const errors = schemaErrors(schema, json);
  return { text, json, toolCalls: [], problem: errors.length > 0 ? `${errors.slice(0, PROBLEMS_SHOWN).join('. ')}.` : null, isCutOff: false };
}

/** Some answers wrap the JSON in a code block. */
function parseJson(text: string): unknown {
  const [, fenced] = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/.exec(text) ?? [];
  try {
    return JSON.parse(fenced ?? text);
  } catch {
    return undefined;
  }
}

/** The second and last request, after an answer that cannot be used. */
export function correctionCall(input: GenerateInput, { text, problem, isCutOff }: Generated): ModelCall<Generated> {
  const purpose = `${input.purpose}, corrected`;
  // Guided output that got stuck once gets stuck again, and its remains would only confuse the model. So it writes freely this time.
  if (isCutOff && input.schema) {
    const request = `Answer with nothing but JSON. It has to fit this JSON schema:\n${JSON.stringify(input.schema.schema)}`;
    return generationCall({ ...input, purpose, messages: [...input.messages, { role: 'user', content: request }] }, { isGuided: false });
  }
  const request = `That answer cannot be used. ${problem} Give the complete answer again, corrected${input.schema ? ', as JSON that fits the schema' : ''}.`;
  return generationCall({ ...input, purpose, messages: [...input.messages, { role: 'assistant', content: text }, { role: 'user', content: request }] });
}
