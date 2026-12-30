/** The tools one agent may use. Every use is checked, limited in size and put on record. */
import type { ToolName } from '../../../shared/domain';
import { schemaErrors } from '../../ai';
import type { ToolCall, ToolDefinition } from '../../contracts';
import { LIMITS } from '../run/limits';
import { shorten } from '../run/prompt';
import type { StepLog } from '../run/tracker';
import { TOOLS } from './registry';
import type { Tool, ToolEnvironment, ToolTypes, ToolUser } from './tool';
import { ToolInputError } from './tool';

export interface ToolBox {
  /** For our own code. A mistake here is a bug and is thrown. */
  use<Name extends ToolName>(name: Name, input: ToolTypes[Name]['input']): Promise<ToolTypes[Name]['output']>;
  /** For a call that a model made. The model reads the result, or why there is none. */
  answer(call: ToolCall): Promise<{ text: string; output: unknown }>;
  /** What a model is told about the tools. */
  definitions(...names: ToolName[]): ToolDefinition[];
}

/** Long lists would make the record of a run unreadable. */
const RECORD_LENGTH = 300;

/** The types of input and output belong together for each name. Once a name is only known while running, that link is lost. */
type AnyTool = Tool<unknown, unknown>;

export function createToolBox(user: ToolUser, environment: ToolEnvironment, record: StepLog['toolCall']): ToolBox {
  const allowed = (name: ToolName): AnyTool => {
    const tool = TOOLS[name] as AnyTool;
    if (!tool.allowedFor.includes(user)) throw new ToolInputError(`The tool ${name} is not available here.`);
    return tool;
  };

  const perform = async (name: ToolName, input: unknown, initiatedBy: 'model' | 'agent'): Promise<{ tool: AnyTool; output: unknown }> => {
    const started = performance.now();
    let described = '';
    const report = (output: string, ok: boolean) => record({ tool: name, initiatedBy, input: shorten(described, RECORD_LENGTH), output: shorten(output, RECORD_LENGTH), ok, durationMs: Math.round(performance.now() - started) });
    try {
      const tool = allowed(name);
      const errors = schemaErrors(tool.input, input);
      if (errors.length > 0) throw new ToolInputError(`${errors.join('. ')}.`);
      described = tool.describe(input);
      const output = await tool.run(input, environment);
      await report(tool.summarize(output), output !== null);
      return { tool, output };
    } catch (error) {
      if (error instanceof ToolInputError) await report(error.message, false);
      throw error;
    }
  };

  return {
    use: async <Name extends ToolName>(name: Name, input: ToolTypes[Name]['input']) => (await perform(name, input, 'agent')).output as ToolTypes[Name]['output'],
    answer: async ({ name, args }) => {
      if (!Object.hasOwn(TOOLS, name)) return { text: `There is no tool ${name}.`, output: null };
      try {
        const { tool, output } = await perform(name as ToolName, args, 'model');
        return { text: shorten(tool.answer(output), LIMITS.toolOutputCharacters), output };
      } catch (error) {
        if (error instanceof ToolInputError) return { text: error.message, output: null };
        throw error;
      }
    },
    definitions: (...names) => names.map((name) => ({ name, description: allowed(name).description, parameters: { ...TOOLS[name].input } })),
  };
}
