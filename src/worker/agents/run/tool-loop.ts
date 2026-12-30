/** Lets the instruction model use tools, for a limited number of turns. */
import type { ToolName } from '../../../shared/domain';
import type { ChatMessage } from '../../contracts';
import type { ToolTypes } from '../tools';
import { LIMITS } from './limits';
import type { StepContext } from './step-context';

export interface ToolLoopInput {
  purpose: string;
  messages: ChatMessage[];
  tools: ToolName[];
  turns: number;
}

/** What a tool found for the model, for the code that goes on with it. */
export type ToolFinding = { [Name in ToolName]: { tool: Name; output: ToolTypes[Name]['output'] } }[ToolName];

export interface ToolLoopResult {
  /** The whole conversation, so that a last question can follow. */
  messages: ChatMessage[];
  findings: ToolFinding[];
}

/** A tool call is short. What the model wants to say is asked for afterwards. */
const MAX_TOKENS = 400;

export async function runToolLoop({ purpose, messages: opening, tools: names, turns }: ToolLoopInput, { models, tools }: Pick<StepContext, 'models' | 'tools'>): Promise<ToolLoopResult> {
  const messages = [...opening];
  const findings: ToolFinding[] = [];
  const asked = new Set<string>();
  for (let turn = 1; turn <= turns; turn += 1) {
    const { value } = await models.generate({ purpose: turn === 1 ? purpose : `${purpose}, turn ${turn}`, messages, tools: tools.definitions(...names), maxTokens: MAX_TOKENS });
    const calls = value.toolCalls.slice(0, LIMITS.toolCallsPerTurn);
    if (calls.length === 0) break;
    messages.push({ role: 'assistant', content: null, toolCalls: calls });
    for (const call of calls) {
      const question = JSON.stringify([call.name, call.args]);
      const isRepeated = asked.has(question);
      asked.add(question);
      const { text, output } = isRepeated ? { text: 'You already have this answer.', output: null } : await tools.answer(call);
      if (output !== null) findings.push({ tool: call.name, output } as ToolFinding);
      messages.push({ role: 'tool', toolCallId: call.id, name: call.name, content: text });
    }
  }
  return { messages, findings };
}
