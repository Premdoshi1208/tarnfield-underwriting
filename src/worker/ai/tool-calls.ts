/** Tool calls as the instruction model writes them, and as our code wants them. */
import type { ToolCall } from '../contracts';
import { UnusableAnswer } from './errors';

type Arguments = Record<string, unknown>;

/**
 * Several calls to one tool can arrive as one call with the arguments written
 * one after another: `{"query":"a"}{"query":"b"}`. This splits them again.
 */
export function splitArguments(text: string): Arguments[] {
  if (text.trim() === '') return [{}];
  const parts: Arguments[] = [];
  let depth = 0;
  let start = 0;
  let isQuoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const character = text[i];
    if (isQuoted) {
      if (character === '\\') i += 1;
      else if (character === '"') isQuoted = false;
    } else if (character === '"') {
      isQuoted = true;
    } else if (character === '{') {
      if (depth === 0) start = i;
      depth += 1;
    } else if (character === '}') {
      depth -= 1;
      if (depth === 0) parts.push(parseArguments(text.slice(start, i + 1)));
    }
  }
  if (depth !== 0 || parts.length === 0) throw new UnusableAnswer('The arguments of a tool call are not valid JSON.');
  return parts;
}

function parseArguments(text: string): Arguments {
  try {
    return JSON.parse(text) as Arguments;
  } catch {
    throw new UnusableAnswer('The arguments of a tool call are not valid JSON.');
  }
}

/** Ids are counted instead of copied. Random ids from the provider would make every follow-up question a new one, and no recorded answer would be found. */
export function readToolCalls(raw: unknown, earlierCalls: number): ToolCall[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .flatMap((call: { function?: { name?: unknown; arguments?: unknown } }) => {
      const { name, arguments: args } = call.function ?? {};
      if (typeof name !== 'string') return [];
      const calls = typeof args === 'string' ? splitArguments(args) : [(args ?? {}) as Arguments];
      return calls.map((each) => ({ name, args: each }));
    })
    .map((call, index) => ({ id: `call_${earlierCalls + index + 1}`, ...call }));
}
