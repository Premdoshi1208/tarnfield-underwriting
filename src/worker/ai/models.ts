/** The models in use and what they cost. */

/** Answers typed questions with calibrated probabilities. */
export const DECISION_MODEL = '@cf/cloudflare/clef-flash';
/** Copies values out of a text. */
export const EXTRACTION_MODEL = '@cf/cloudflare/clairic-flash';
/** Follows instructions, writes and calls tools. */
export const INSTRUCTION_MODEL = '@cf/google/gemma-4-26b-a4b-it';
export const EMBEDDING_MODEL = '@cf/google/embeddinggemma-2';

/** Published neurons per million tokens. */
const RATES: Record<string, { input: number; output: number }> = {
  [DECISION_MODEL]: { input: 3_455, output: 0 },
  [EXTRACTION_MODEL]: { input: 9_091, output: 0 },
  [INSTRUCTION_MODEL]: { input: 9_091, output: 27_273 },
  [EMBEDDING_MODEL]: { input: 154, output: 0 },
};

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  neurons: number;
}

/** A close enough guess for English text when a response does not report its tokens. */
const CHARACTERS_PER_TOKEN = 4;

/** Reads what a call consumed. A figure in neurons from the provider wins over our own calculation. */
export function usageOf(model: string, input: unknown, output: unknown): Usage {
  const reported = (output as { usage?: Record<string, unknown> } | null)?.usage ?? {};
  const count = (...names: string[]) => names.map((name) => reported[name]).find((value): value is number => typeof value === 'number');
  const inputTokens = count('input_tokens', 'prompt_tokens') ?? Math.ceil(JSON.stringify(input).length / CHARACTERS_PER_TOKEN);
  const outputTokens = count('output_tokens', 'completion_tokens') ?? 0;
  const rate = RATES[model] ?? { input: 0, output: 0 };
  return { inputTokens, outputTokens, neurons: count('neurons') ?? (inputTokens * rate.input + outputTokens * rate.output) / 1_000_000 };
}
