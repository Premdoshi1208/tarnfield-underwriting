/** The model gateway: four kinds of requests, with a substitute where another model can do the job. */
import type { ModelCallRecord } from '../../shared/domain';
import type { ModelFailureReason, ModelGateway, ModelReply } from '../contracts';
import { decisionCall, readSubstituteDecision, substituteDecision } from './decision';
import { embeddingCall } from './embedding';
import { classifyFailure, ModelUnavailableError } from './errors';
import { extractionCall, readSubstituteExtraction, substituteExtraction } from './extraction';
import type { Generated, GenerateInput } from './generation';
import { correctionCall, generationCall } from './generation';
import type { GatewayOptions, ModelCall } from './inference';
import { createRunCall } from './inference';

/** Another model only helps when the trouble is with this one, not with the allowance or the whole service. */
const SUBSTITUTABLE: ReadonlySet<ModelFailureReason> = new Set<ModelFailureReason>(['error', 'timeout', 'invalid_output']);

export function createModelGateway(options: GatewayOptions): ModelGateway {
  const run = createRunCall(options);

  const generate = async (input: GenerateInput): Promise<ModelReply<Generated>> => {
    const first = await run(generationCall(input));
    if (first.value.problem === null) return first;
    const second = await run(correctionCall(input, first.value));
    const record = { ...sumOf(first.record, second.record), purpose: input.purpose };
    const { problem } = second.value;
    if (problem !== null) throw new ModelUnavailableError('invalid_output', problem, { ...record, ok: false, error: problem });
    return { value: second.value, record };
  };

  /** Asks the instruction model when the model made for the task does not answer. The record names the one that did. */
  const withSubstitute = async <T>(call: ModelCall<T>, substitute: () => GenerateInput, read: (json: unknown) => T): Promise<ModelReply<T>> => {
    try {
      return await run(call);
    } catch (error) {
      if (!(error instanceof ModelUnavailableError) || !SUBSTITUTABLE.has(error.reason)) throw error;
      const { value, record } = await generate(substitute());
      const note = `${call.model.split('/').at(-1)!} did not answer, so this model did. ${error.message}`;
      const answered = { ...record, task: call.task, attempts: record.attempts + (error.record?.attempts ?? 0), error: note };
      try {
        return { value: read(value.json), record: answered };
      } catch (unusable) {
        const { reason, message } = classifyFailure(unusable);
        throw new ModelUnavailableError(reason, message, { ...answered, ok: false, error: message });
      }
    }
  };

  return {
    decide: (input) => withSubstitute(decisionCall(input), () => substituteDecision(input), (json) => readSubstituteDecision(input.questions, json)),
    extract: (input) => withSubstitute(extractionCall(input), () => substituteExtraction(input), (json) => readSubstituteExtraction(input.fields, json)),
    generate: async (input) => {
      const { value: { text, json, toolCalls }, record } = await generate(input);
      return { value: { text, json, toolCalls }, record };
    },
    embed: (input) => run(embeddingCall(input)),
  };
}

/** One entry for a request that took two calls. */
const sumOf = (first: ModelCallRecord, second: ModelCallRecord): ModelCallRecord => ({
  ...second,
  mode: first.mode === 'live' ? 'live' : second.mode,
  latencyMs: first.latencyMs + second.latencyMs,
  inputTokens: first.inputTokens + second.inputTokens,
  outputTokens: first.outputTokens + second.outputTokens,
  neurons: first.neurons + second.neurons,
  attempts: first.attempts + second.attempts,
});
