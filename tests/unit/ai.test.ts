/** The model gateway with a scripted provider: what it asks, what it counts, and what happens when an answer is late, broken or missing. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ModelCallRecord } from '../../src/shared/domain';
import { createModelGateway, DECISION_MODEL, EMBEDDING_MODEL, EXTRACTION_MODEL, INSTRUCTION_MODEL, type ModelUnavailableError, schemaErrors } from '../../src/worker/ai';
import { usageState } from '../../src/worker/ai/limits';
import { splitArguments } from '../../src/worker/ai/tool-calls';
import type { CachedInference, InferenceStore, UsageLimits } from '../../src/worker/contracts';

// ---- A provider and a store that do as they are told ------------------------------

type Request = Record<string, any>;
type Reply = object | Error | Promise<object>;

function setUp(replies: Reply[], options: Partial<Parameters<typeof createModelGateway>[0]> & { used?: UsageLimits } = {}) {
  const requests: Array<{ model: string; input: Request }> = [];
  const records: ModelCallRecord[] = [];
  const answers = new Map<string, CachedInference>();
  const { used = { workspace: 0, global: 0 }, ...others } = options;
  let counted = 0;
  const store: InferenceStore = {
    get: async (key) => answers.get(key) ?? null,
    put: async (key, answer) => { answers.set(key, answer); },
    usage: async () => used,
    addUsage: async (neurons) => { counted += neurons; },
  };
  const ai = {
    run: async (model: string, input: Request) => {
      requests.push({ model, input });
      const reply = replies.shift();
      if (reply === undefined) throw new Error('5006: The test did not expect this request.');
      if (reply instanceof Error) throw reply;
      return reply;
    },
  };
  const gateway = createModelGateway({ ai, store, mode: 'auto', limits: { workspace: 1_000, global: 5_000 }, onRecord: (record) => records.push(record), ...others });
  return { gateway, requests, records, answers, counted: () => counted };
}

const chat = (content: string, { finish = 'stop', neurons = 10 } = {}) => ({ choices: [{ message: { content }, finish_reason: finish }], usage: { prompt_tokens: 100, completion_tokens: 20, neurons } });
const judged = (probability: number) => ({ answers: { covered: { type: 'noul', noul: probability } }, usage: { input_tokens: 50 } });
const after = <T>(ms: number, reply: T): Promise<T> => new Promise((resolve) => setTimeout(() => resolve(reply), ms));

const SCHEMA = { type: 'object', properties: { amount: { type: 'number' } }, required: ['amount'], additionalProperties: false };
const QUESTION = { purpose: 'Read the amount', messages: [{ role: 'system' as const, content: 'Read the amount.' }, { role: 'user' as const, content: 'It is $5.' }], schema: { name: 'amount', schema: SCHEMA }, maxTokens: 50 };
const JUDGE = { purpose: 'Judge', state: 'The roof is new.', questions: { covered: { type: 'noul' as const, instructions: 'Is the roof new?' } } };

/** Pauses between retries and time limits pass at once. */
async function withoutWaiting<T>(work: Promise<T>): Promise<T | ModelUnavailableError> {
  const settled = work.catch((error: ModelUnavailableError) => error);
  await vi.runAllTimersAsync();
  return settled;
}

afterEach(() => vi.useRealTimers());

// ---- Tests ------------------------------------------------------------------------

describe('recorded answers', () => {
  it('are reused for exactly the same question', async () => {
    const { gateway, requests, records } = setUp([chat('{"amount":5}'), chat('{"amount":6}')]);
    const [first, second] = [await gateway.generate(QUESTION), await gateway.generate(QUESTION)];
    expect(second.value.json).toEqual(first.value.json);
    expect(records.map(({ mode, neurons }) => [mode, neurons])).toEqual([['live', 10], ['cached', 0]]);
    await gateway.generate({ ...QUESTION, messages: [{ role: 'user', content: 'It is $6.' }] });
    expect(requests).toHaveLength(2);
  });

  it('are ignored in live mode and replaced by the new answer', async () => {
    const { gateway, answers } = setUp([chat('{"amount":5}'), chat('{"amount":6}')], { mode: 'live' });
    await gateway.generate(QUESTION);
    expect((await gateway.generate(QUESTION)).value.json).toEqual({ amount: 6 });
    expect([...answers.values()].map(({ output }) => output)).toEqual([chat('{"amount":6}')]);
  });

  it('are all there is in replay mode, where a new question counts as an outage', async () => {
    const { gateway, answers } = setUp([judged(0.9)]);
    await gateway.decide(JUDGE);
    const store: InferenceStore = { get: async (key) => answers.get(key) ?? null, put: async () => undefined, usage: async () => ({ workspace: 0, global: 0 }), addUsage: async () => undefined };
    const replay = createModelGateway({ ai: null, provider: 'replay', store, mode: 'live', limits: { workspace: 1, global: 1 } });
    expect((await replay.decide(JUDGE)).record.mode).toBe('cached');
    await expect(replay.decide({ ...JUDGE, state: 'The roof is old.' })).rejects.toMatchObject({ reason: 'outage' });
  });

  it('are kept for each text of an embedding request, so that new combinations only ask for the missing one', async () => {
    const vectors = (...rows: number[][]) => ({ data: rows.map((embedding) => ({ embedding })) });
    const { gateway, requests } = setUp([vectors([1, 0], [0, 1]), vectors([1, 0], [0, 1], [1, 1])]);
    await gateway.embed({ purpose: 'Index', texts: ['roof', 'flood'] });
    expect((await gateway.embed({ purpose: 'Index', texts: ['flood'] })).value).toEqual([[0, 1]]);
    expect((await gateway.embed({ purpose: 'Index', texts: ['flood', 'roof'] })).value).toEqual([[0, 1], [1, 0]]);
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ model: EMBEDDING_MODEL, input: { dimensions: 256 } });
  });
});

describe('failures', () => {
  it('are tried again when they may pass', async () => {
    vi.useFakeTimers();
    const { gateway, requests, records } = setUp([new Error('3040: Capacity temporarily exceeded'), new Error('Network connection lost'), judged(0.8)]);
    expect(await withoutWaiting(gateway.decide(JUDGE))).toMatchObject({ value: { covered: { probability: 0.8 } } });
    expect(requests).toHaveLength(3);
    expect(records).toMatchObject([{ attempts: 3, ok: true }]);
  });

  it.each([
    ['the allowance of the account is used up', '4006: you have used up your daily free allocation of 10,000 neurons', 'budget'],
    ['the model does not exist', '5007: No such model', 'error'],
  ])('are not tried again when %s', async (_label, message, reason) => {
    const { gateway, requests } = setUp([new Error(message)]);
    await expect(gateway.generate({ ...QUESTION, schema: undefined })).rejects.toMatchObject({ reason });
    expect(requests).toHaveLength(1);
  });

  it('do not start at all while the outage is switched on or the allowance is used up', async () => {
    const outage = setUp([judged(1)], { isOutage: () => true });
    await expect(outage.gateway.decide(JUDGE)).rejects.toMatchObject({ reason: 'outage' });
    const spent = setUp([judged(1)], { used: { workspace: 1_000, global: 1_000 } });
    await expect(spent.gateway.decide(JUDGE)).rejects.toMatchObject({ reason: 'budget' });
    expect([...outage.requests, ...spent.requests]).toEqual([]);
  });

  it('end at once when the run was stopped', async () => {
    const stop = new AbortController();
    const { gateway } = setUp([new Promise<object>(() => undefined)], { signal: stop.signal });
    const waiting = expect(gateway.decide(JUDGE)).rejects.toMatchObject({ message: 'The run was stopped.' });
    stop.abort();
    await waiting;
  });
});

describe('a slow answer', () => {
  it('is overtaken by a second call, and both are counted', async () => {
    vi.useFakeTimers();
    const { gateway, requests, records, answers, counted } = setUp([after(50_000, chat('{"amount":1}')), after(2_000, chat('{"amount":2}'))]);
    const answer = gateway.generate(QUESTION);
    await vi.advanceTimersByTimeAsync(14_000);
    expect(requests).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(4_000);
    expect((await answer).value.json).toEqual({ amount: 2 });
    expect(records).toMatchObject([{ attempts: 2, ok: true }]);

    await vi.runAllTimersAsync();
    expect(counted()).toBe(20);
    expect([...answers.values()].map(({ output }) => output)).toEqual([chat('{"amount":2}')]);
  });

  it('fails after the time limit when the second call hangs too', async () => {
    vi.useFakeTimers();
    const forever = new Promise<object>(() => undefined);
    const { gateway, requests } = setUp([forever, forever]);
    expect(await withoutWaiting(gateway.generate({ ...QUESTION, schema: undefined }))).toMatchObject({ reason: 'timeout', message: 'No answer within 60 seconds.' });
    expect(requests).toHaveLength(2);
  });

  it('gets no second call when it fails by itself', async () => {
    vi.useFakeTimers();
    const { gateway, requests } = setUp([new Error('5007: No such model')]);
    await withoutWaiting(gateway.generate({ ...QUESTION, schema: undefined }));
    expect(requests).toHaveLength(1);
  });
});

describe('answers in JSON', () => {
  it('are asked for with the schema, on one line, and with a stop that is no part of the question', async () => {
    const { gateway, requests, answers } = setUp([chat('{"amount":5}')]);
    await gateway.generate(QUESTION);
    const { input } = requests[0]!;
    expect(input.response_format.json_schema).toMatchObject({ name: 'amount', strict: true, schema: SCHEMA });
    expect(input.messages[0].content).toMatch(/^Read the amount\.\nWrite the JSON on a single line/);
    expect(input.stop).toContain('\n\n\n');
    // The key of the recording has to be the same without the stop.
    const { stop: _stop, ...question } = input;
    const { hashOf } = await import('../../src/worker/workspace/canonical');
    expect([...answers.keys()]).toEqual([hashOf({ model: INSTRUCTION_MODEL, input: question })]);
  });

  it('go back once with what is wrong', async () => {
    const { gateway, requests, records } = setUp([chat('{"amount":"five"}'), chat('{"amount":5}')]);
    expect((await gateway.generate(QUESTION)).value.json).toEqual({ amount: 5 });
    const { messages } = requests[1]!.input;
    expect(messages.at(-2)).toEqual({ role: 'assistant', content: '{"amount":"five"}' });
    expect(messages.at(-1).content).toContain('amount must be number, not string');
    expect(records).toHaveLength(2);
  });

  it('are asked for again without the remains and without guidance when the first one has no end', async () => {
    const { gateway, requests } = setUp([chat(`{"amount":5${'\n  '.repeat(40)}`, { finish: 'length' }), chat('```json\n{"amount":5}\n```')]);
    expect((await gateway.generate(QUESTION)).value.json).toEqual({ amount: 5 });
    const { input } = requests[1]!;
    expect(input.response_format).toBeUndefined();
    expect(input.messages).toHaveLength(3);
    expect(input.messages.at(-1).content).toContain(JSON.stringify(SCHEMA));
  });

  it('are given up after the second failure', async () => {
    const { gateway } = setUp([chat('{"amount":null}'), chat('{}')]);
    await expect(gateway.generate(QUESTION)).rejects.toMatchObject({ reason: 'invalid_output', message: 'amount is missing.' });
  });

  it('count both calls in the record of the request', async () => {
    const { gateway } = setUp([chat('{}'), chat('{"amount":5}')]);
    expect((await gateway.generate(QUESTION)).record).toMatchObject({ purpose: 'Read the amount', attempts: 2, inputTokens: 200, outputTokens: 40, neurons: 20 });
  });
});

describe('the schema check', () => {
  const claims = { type: 'object', required: ['claims'], additionalProperties: false, properties: { claims: { type: 'array', maxItems: 2, items: { type: 'object', properties: { paid: { type: ['number', 'null'], minimum: 0 }, status: { enum: ['open', 'closed'] } } } } } };
  it.each([
    [{ claims: [{ paid: 5, status: 'open' }, { paid: null }] }, []],
    [{ claims: [{ paid: '5' }] }, ['claims[0].paid must be number or null, not string']],
    [{ claims: [{ paid: -1, status: 'reopened' }] }, ['claims[0].paid must be at least 0', 'claims[0].status must be one of "open", "closed"']],
    [{ claims: [{}, {}, {}] }, ['claims must have at most 2 items']],
    [{ other: 1 }, ['claims is missing', 'other is not expected']],
    [[], ['The answer must be object, not array']],
  ])('of %j', (value, errors) => {
    expect(schemaErrors(claims, value)).toEqual(errors);
  });
});

describe('a model that does not answer', () => {
  it('is replaced by the instruction model for a decision, and the record says so', async () => {
    const { gateway, requests } = setUp([new Error('5007: No such model'), chat('{"covered":0.7}')]);
    const { value, record } = await gateway.decide(JUDGE);
    expect(value).toEqual({ covered: { type: 'noul', probability: 0.7 } });
    expect(record).toMatchObject({ model: INSTRUCTION_MODEL, task: 'judge', ok: true, error: expect.stringContaining('clef-flash did not answer') });
    expect(requests.map(({ model }) => model)).toEqual([DECISION_MODEL, INSTRUCTION_MODEL]);
  });

  it('is replaced for extraction too, where no confidence is claimed', async () => {
    const { gateway, requests } = setUp([{ answers: {} }, chat('{"insured":"Delmar Print Works, LLC"}')]);
    const { value } = await gateway.extract({ purpose: 'Read', state: 'Insured: Delmar Print Works, LLC', fields: { insured: { type: 'text' } } });
    expect(value).toEqual({ insured: { value: 'Delmar Print Works, LLC', confidence: null, nullProbability: null, span: null, valid: true } });
    expect(requests.map(({ model }) => model)).toEqual([EXTRACTION_MODEL, INSTRUCTION_MODEL]);
  });

  it('is not replaced when the allowance is the problem', async () => {
    const { gateway, requests } = setUp([new Error('4006: daily free allocation used')]);
    await expect(gateway.decide(JUDGE)).rejects.toMatchObject({ reason: 'budget' });
    expect(requests).toHaveLength(1);
  });
});

describe('tool calls', () => {
  const calling = (...calls: Array<[string, string]>) => ({ choices: [{ message: { content: null, tool_calls: calls.map(([name, args], index) => ({ id: `chatcmpl-${Math.random()}-${index}`, function: { name, arguments: args } })) } }] });

  it('get ids that are the same in every run', async () => {
    const { gateway } = setUp([calling(['search_document', '{"query":"roof"}'], ['search_document', '{"query":"flood"}'])]);
    const earlier = { role: 'assistant' as const, content: null, toolCalls: [{ id: 'call_1', name: 'search_document', args: {} }] };
    const { value } = await gateway.generate({ purpose: 'Search', messages: [{ role: 'user', content: 'Search' }, earlier, { role: 'tool', toolCallId: 'call_1', name: 'search_document', content: 'Nothing' }], tools: [], maxTokens: 50 });
    expect(value.toolCalls).toEqual([{ id: 'call_2', name: 'search_document', args: { query: 'roof' } }, { id: 'call_3', name: 'search_document', args: { query: 'flood' } }]);
  });

  it.each([
    ['one set of arguments', '{"query":"a"}', [{ query: 'a' }]],
    ['two sets written one after the other', '{"query":"a"}{"query":"b"}', [{ query: 'a' }, { query: 'b' }]],
    ['braces and quotes inside a text', String.raw`{"query":"a } \" {"}`, [{ query: 'a } " {' }]],
    ['no arguments', '', [{}]],
  ])('split %s', (_label, text, expected) => {
    expect(splitArguments(text)).toEqual(expected);
  });

  it.each(['{"query":"a"', '{query: a}'])('reject broken arguments such as %s', (text) => {
    expect(() => splitArguments(text)).toThrow('not valid JSON');
  });
});

describe('the daily allowance', () => {
  const limits = { workspace: 100, network: 200, global: 1_000 };
  it.each<[string, UsageLimits, string]>([
    ['nothing used', { workspace: 0, global: 0 }, 'available'],
    ['half of the workspace', { workspace: 50, global: 50 }, 'half_used'],
    ['all of the network', { workspace: 10, network: 200, global: 300 }, 'used_up'],
    ['all of everyone', { workspace: 0, network: 0, global: 1_000 }, 'used_up'],
  ])('with %s', (_label, used, state) => {
    expect(usageState(used, limits)).toBe(state);
  });

  it('is calculated from the tokens when the provider gives no neurons', async () => {
    const { gateway } = setUp([{ choices: [{ message: { content: 'Yes' } }], usage: { prompt_tokens: 1_000, completion_tokens: 1_000 } }]);
    const { record } = await gateway.generate({ ...QUESTION, schema: undefined });
    expect(record.neurons).toBeCloseTo(9.091 + 27.273, 3);
  });
});
