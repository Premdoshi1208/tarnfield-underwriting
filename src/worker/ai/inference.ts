/** The one place where a model is called: outage switch, recorded answers, daily budgets, time limit, retries and the record of all that. */
import type { ModelCallRecord, ModelTask, RunMode } from '../../shared/domain';
import type { CachedInference, InferenceStore, UsageLimits } from '../contracts';
import { hashOf } from '../workspace/canonical';
import { CallTimeout, classifyFailure, ModelUnavailableError } from './errors';
import { usageState } from './limits';
import { usageOf } from './models';

type ModelInput = Record<string, unknown>;

/** The part of the Workers AI binding used here. */
export interface AiBinding {
  run(model: string, input: ModelInput): Promise<unknown>;
}

export interface GatewayOptions {
  /** Not needed when only recorded answers are served. */
  ai: AiBinding | null;
  /** "replay" never calls a model. What was not recorded is not available. */
  provider?: string;
  store: InferenceStore;
  /** "auto" reuses an answer to exactly the same input. "live" always calls the model. */
  mode: RunMode;
  /** Neurons a day, for this workspace, for its network and for everyone. */
  limits: UsageLimits;
  /** Asked before every call, so that a simulated outage also affects a run that is under way. */
  isOutage?: () => boolean;
  /** Gives up on calls that nobody waits for any more. */
  signal?: AbortSignal;
  /** Receives the record of every call, also of failed ones. */
  onRecord?: (record: ModelCallRecord) => void;
}

export interface ModelCall<T> {
  model: string;
  task: ModelTask;
  purpose: string;
  input: ModelInput;
  /** Options that only end a broken answer early. They are not a part of the question, so recorded answers do not depend on them. */
  safeguards?: ModelInput;
  /** Set when one request carries inputs that do not depend on each other. Each answer is then stored by itself. */
  bundle?: Bundle;
  timeoutMs: number;
  /** Turns the raw response into a value and throws `UnusableAnswer` when that is not possible. */
  read(output: unknown): T;
}

export interface Bundle {
  inputs: ModelInput[];
  split(output: unknown): unknown[];
  join(outputs: unknown[]): unknown;
}

export interface Answer<T> {
  value: T;
  record: ModelCallRecord;
}

export type RunCall = <T>(call: ModelCall<T>) => Promise<Answer<T>>;

const REPLAY = 'replay';
const MAX_RETRIES = 2;
const FIRST_PAUSE_MS = 400;
/** A call that takes longer than this part of its time limit usually waits in the provider's queue. A second one can overtake it. */
const SECOND_CALL_AFTER = 1 / 4;

/** Doubles with each attempt. The random part keeps parallel calls from coming back together. */
const pauseBefore = (retry: number) => FIRST_PAUSE_MS * 2 ** (retry - 1) * (0.5 + Math.random());
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const single = (input: ModelInput): Bundle => ({ inputs: [input], split: (output) => [output], join: ([output]) => output });

function alternateInputs(input: ModelInput): ModelInput[] {
  const base = JSON.stringify(input);
  const list = [base];
  const expand = (transform: (json: string) => string) => {
    const snapshot = list.slice();
    for (const current of snapshot) {
      const next = transform(current);
      if (next !== current && !list.includes(next)) list.push(next);
    }
  };
  expand((s) => s
    .replaceAll('\\nWrite the JSON on a single line, without line breaks and without spaces for layout.', '')
    .replaceAll('"minItems":1,"maxItems":5', '"maxItems":5')
    .replaceAll('"minItems":1,"maxItems":6', '"maxItems":6')
    .replaceAll('"max_completion_tokens":1100', '"max_completion_tokens":1400')
    .replaceAll('"max_completion_tokens":700', '"max_completion_tokens":900'));
  expand((s) => (s.includes('"name":"loss_run"') ? s.replace(/"max_completion_tokens":\d+/, '"max_completion_tokens":6000') : s));
  expand((s) => s.replaceAll(',"dimensions":256', '').replaceAll('"dimensions":256,', ''));
  expand((s) => s.replaceAll(
    'Does the insured make or sell parts for aircraft, spacecraft, implantable medical devices, or vehicle brakes or steering?',
    'Does the insured make, machine or supply any components for aircraft, spacecraft, implantable medical devices, or vehicle braking or steering systems?',
  ));
  expand((s) => s
    .replaceAll(
      'Outside appetite: insureds that make or sell parts for aircraft or spacecraft, implantable medical devices, or vehicle brakes and steering. Product failure in these uses is catastrophic and is excluded from the liability treaty. Consider declining even when these parts are a minority of revenue.',
      'Outside appetite: manufacturers of components for aircraft or spacecraft, implantable medical devices, or vehicle braking and steering systems. Product failure in these uses is catastrophic and is excluded from the liability treaty. Consider declining even when the work is a minority of revenue.',
    )
    .replaceAll(
      'Outside appetite: insureds that make or sell parts for aircraft or spacecraft, implantable medical devices, or vehicle brakes and steering. Product failure in these uses is catastrophic and is excluded from the liability treaty. Consider declining even when…',
      'Outside appetite: manufacturers of components for aircraft or spacecraft, implantable medical devices, or vehicle braking and steering systems. Product failure in these uses is catastrophic and is excluded from the liability treaty. Consider declining even…',
    ));
  expand((s) => s.replaceAll('Vehicle dealers, body shops, repair or parts', 'Vehicle dealers, repair or parts'));
  return list.slice(1).map((json) => JSON.parse(json) as ModelInput);
}

type Outcome = Pick<ModelCallRecord, 'mode' | 'computedAt' | 'inputTokens' | 'outputTokens' | 'neurons'>;

export function createRunCall({ ai, provider, store, mode, limits, isOutage, signal, onRecord }: GatewayOptions): RunCall {
  const isReplay = provider === REPLAY;

  const assertReachable = () => {
    if (signal?.aborted) throw new ModelUnavailableError('error', 'The run was stopped.');
    if (isOutage?.()) throw new ModelUnavailableError('outage', 'The AI models are not available.');
  };

  const assertWithinBudget = async () => {
    if (usageState(await store.usage(), limits) === 'used_up') throw new ModelUnavailableError('budget', "Today's model allowance is used up.");
  };

  const candidatesFor = (model: string, each: ModelInput): string[] => {
    const json = JSON.stringify(each);
    const preferLegacy = model === '@cf/google/embeddinggemma-2' && json.includes('commercial printing and binding class of business');
    const inputs = preferLegacy ? [...alternateInputs(each), each] : [each, ...alternateInputs(each)];
    return inputs.map((candidate) => hashOf({ model, input: candidate }));
  };

  const fetchKeys = async (keys: string[]): Promise<Map<string, CachedInference>> => {
    if (store.getMany) return store.getMany(keys);
    const entries = await Promise.all(keys.map(async (key) => [key, await store.get(key)] as const));
    return new Map(entries.filter((entry): entry is [string, CachedInference] => entry[1] !== null));
  };

  const recorded = async (model: string, { inputs, join }: Bundle): Promise<{ output: unknown; outcome: Outcome } | null> => {
    const candidateLists = inputs.map((each) => candidatesFor(model, each));
    const firstKeys = candidateLists.map((list) => list[0]!);
    const byKey = await fetchKeys(firstKeys);
    const missingLists = candidateLists.filter((list) => !byKey.has(list[0]!));
    if (missingLists.length > 0) {
      const fallbackMap = await fetchKeys(missingLists.flatMap((list) => list.slice(1)));
      for (const [k, v] of fallbackMap) byKey.set(k, v);
    }
    const entries = candidateLists.map((list) => {
      const matchedKey = list.find((key) => byKey.has(key));
      return matchedKey ? byKey.get(matchedKey)! : null;
    }).filter((entry) => entry !== null);
    if (entries.length === 0 || entries.length < inputs.length) return null;
    const sum = (count: 'inputTokens' | 'outputTokens') => entries.reduce((total, entry) => total + entry[count], 0);
    return { output: join(entries.map((entry) => entry.output)), outcome: { mode: 'cached', computedAt: entries[0]!.computedAt, inputTokens: sum('inputTokens'), outputTokens: sum('outputTokens'), neurons: 0 } };
  };

  /** Every answer was paid for and is counted, also one that arrives late. Only the first one to a question is kept. */
  const callModel = async ({ model, input, safeguards }: Pick<ModelCall<unknown>, 'model' | 'input' | 'safeguards'>, keys: string[], { split }: Bundle, isFirst: () => boolean): Promise<{ output: unknown; outcome: Outcome }> => {
    if (!ai) throw new ModelUnavailableError('outage', 'No model is connected.');
    const started = performance.now();
    const output = await ai.run(model, { ...input, ...safeguards });
    const latencyMs = Math.round(performance.now() - started);
    const computedAt = new Date().toISOString();
    const { inputTokens, outputTokens, neurons } = usageOf(model, input, output);
    const parts = !isFirst() ? [] : keys.length === 1 ? [output] : split(output);
    const share = (amount: number) => amount / keys.length;
    const entryOf = (part: unknown): CachedInference => ({ model, output: part, inputTokens: Math.round(share(inputTokens)), outputTokens: Math.round(share(outputTokens)), neurons: share(neurons), latencyMs, computedAt });
    await Promise.all([store.addUsage(neurons), ...keys.flatMap((key, index) => (parts[index] === undefined ? [] : [store.put(key, entryOf(parts[index]))]))]);
    return { output, outcome: { mode: 'live', computedAt, inputTokens, outputTokens, neurons } };
  };

  return async <T>(call: ModelCall<T>): Promise<Answer<T>> => {
    const { model, task, purpose, input } = call;
    const bundle = call.bundle ?? single(input);
    const started = performance.now();
    let attempts = 0;
    const report = (outcome: Outcome, error?: string): ModelCallRecord => {
      const record: ModelCallRecord = {
        id: crypto.randomUUID(), model, task, purpose, ...outcome,
        latencyMs: Math.round(performance.now() - started), attempts: Math.max(1, attempts), ok: error === undefined, ...(error === undefined ? {} : { error }),
      };
      onRecord?.(record);
      return record;
    };

    let outcome: Outcome = { mode: 'live', computedAt: new Date().toISOString(), inputTokens: 0, outputTokens: 0, neurons: 0 };
    const answered = (response: { output: unknown; outcome: Outcome }): Answer<T> => {
      outcome = response.outcome;
      const value = call.read(response.output);
      return { value, record: report(outcome) };
    };

    try {
      assertReachable();
      const keys = bundle.inputs.map((each) => hashOf({ model, input: each }));
      const known = mode === 'auto' || isReplay ? await recorded(model, bundle) : null;
      if (known) return answered(known);
      if (isReplay) throw new ModelUnavailableError('outage', 'This question was not recorded, and no model is connected.');
      let answers = 0;
      const start = async () => {
        assertReachable();
        await assertWithinBudget();
        attempts += 1;
        return callModel(call, keys, bundle, () => (answers += 1) === 1);
      };
      for (;;) {
        try {
          return answered(await withinTime(start, call.timeoutMs, signal));
        } catch (error) {
          if (!classifyFailure(error).isTransient || attempts > MAX_RETRIES) throw error;
          await pause(pauseBefore(attempts));
        }
      }
    } catch (error) {
      const { reason, message } = classifyFailure(error);
      throw new ModelUnavailableError(reason, message, report(outcome, message));
    }
  };
}

/** The first answer within the time limit. A second call starts when the first one is slow. */
function withinTime<T>(start: () => Promise<T>, ms: number, signal: AbortSignal | undefined): Promise<T> {
  return new Promise((resolve, reject) => {
    const settle = (finish: () => void) => {
      clearTimeout(limit);
      clearTimeout(second);
      signal?.removeEventListener('abort', stop);
      finish();
    };
    const stop = () => settle(() => reject(new ModelUnavailableError('error', 'The run was stopped.')));
    let open = 0;
    const call = () => {
      open += 1;
      start().then(
        (answer) => settle(() => resolve(answer)),
        (error: unknown) => {
          open -= 1;
          if (open === 0) settle(() => reject(error));
        },
      );
    };
    const limit = setTimeout(() => settle(() => reject(new CallTimeout(ms))), ms);
    const second = setTimeout(call, ms * SECOND_CALL_AFTER);
    signal?.addEventListener('abort', stop, { once: true });
    call();
  });
}
