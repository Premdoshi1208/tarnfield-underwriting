/**
 * A run of the agents without a network: the parsed files of a fictional submission, and a stand-in for the four models.
 *
 * The stand-in answers every kind of question that the agents ask the way a careful model would, from the known answers of the
 * scenario or from the text it is given. Tests replace single answers to see what happens when a model is wrong or silent.
 */
import type { AgentRun, DocClass, DocKind, DocSource, DocumentRecord, FactKey, GuideVersion, ModelCallRecord, ParsedDocument } from '../../src/shared/domain';
import { addBusinessDays, parseDate, parseMoney } from '../../src/shared/format';
import { CURRENT_GUIDE } from '../../src/shared/guide';
import { buildPackage, buildReply, SCENARIOS } from '../../src/synthetic';
import { applicationAnswers, type HazardKey } from '../../src/synthetic/render/application/answers';
import { receivedAt, SCENARIO_CLASSES } from '../../src/synthetic/scenarios';
import type { Scenario, ScenarioApplication } from '../../src/synthetic/types';
import { runPipeline } from '../../src/worker/agents';
import { APPLICATION_GROUPS } from '../../src/worker/agents/extraction/application-groups';
import { DECISION_MODEL, EMBEDDING_MODEL, EXTRACTION_MODEL, INSTRUCTION_MODEL, type JsonSchema, ModelUnavailableError, schemaErrors } from '../../src/worker/ai';
import type { DecisionAnswer, DecisionQuestion, LoadedDocument, ModelFailureReason, ModelGateway, ModelReply, ParseInput, PipelineDeps, PipelineInput, PipelineResult } from '../../src/worker/contracts';
import { parseDocument, parseEmail, sha256Hex } from '../../src/worker/documents';

// ---- Files ------------------------------------------------------------------------

export const NOW = new Date('2026-12-30T22:00:00.000Z');
export const GUIDE: GuideVersion = { ...CURRENT_GUIDE, contentHash: 'test' };

export function scenarioNamed(id: string): Scenario {
  const scenario = SCENARIOS.find((candidate) => candidate.id === id || candidate.ref === id);
  if (!scenario) throw new Error(`There is no scenario ${id}.`);
  return scenario;
}

type Arrival = Pick<DocumentRecord, 'submissionId' | 'receivedAt' | 'source'>;

async function onFile(filename: string, kind: DocKind, parsed: ParsedDocument, arrival: Arrival): Promise<LoadedDocument> {
  const sha256 = await sha256Hex(`${filename} ${parsed.text}`);
  const id = `doc-${arrival.submissionId}-${sha256.slice(0, 12)}`;
  return { parsed, record: { ...arrival, id, filename, kind, sha256, mime: '', bytes: parsed.text.length, messageId: null, classification: null, parseStatus: 'parsed', url: '' } };
}

async function readFile(file: ParseInput, arrival: Arrival): Promise<LoadedDocument> {
  const read = await parseDocument(file);
  if (!read.ok) throw new Error(read.message);
  return onFile(file.filename, read.kind, read.doc, arrival);
}

async function load(scenario: Scenario, source: DocSource): Promise<LoadedDocument[]> {
  const sent = await (source === 'original' ? buildPackage(scenario) : buildReply(scenario));
  if (!sent) return [];
  const { email, files } = sent;
  const first = receivedAt(scenario.history, NOW);
  const arrival: Arrival = { submissionId: scenario.ref, source, receivedAt: (source === 'original' ? first : addBusinessDays(first, 1)).toISOString() };
  const letter = parseEmail({ from: `${email.fromName} <${email.from}>`, to: email.to, subject: email.subject, body: email.body, at: arrival.receivedAt });
  return Promise.all([
    onFile(`${source === 'original' ? 'Email' : 'Reply'} from ${email.fromName}`, 'email', letter, arrival),
    ...files.map(({ filename, mime, bytes }) => readFile({ filename, mime, bytes }, arrival)),
  ]);
}

/** Rendering and parsing the files takes most of the time of a test, so it happens once for each scenario. */
const parsedFiles = { original: new WeakMap<Scenario, Promise<LoadedDocument[]>>(), broker_reply: new WeakMap<Scenario, Promise<LoadedDocument[]>>() };

/** The email and its attachments, or those of the broker's reply. */
export function filesOf(scenario: Scenario, source: keyof typeof parsedFiles = 'original'): Promise<LoadedDocument[]> {
  const files = parsedFiles[source].get(scenario) ?? load(scenario, source);
  parsedFiles[source].set(scenario, files);
  return files;
}

/** A text file written for one test. A person has said what it is, so no model is asked. */
export async function textFile(filename: string, text: string, docClass: DocClass): Promise<LoadedDocument> {
  const { parsed, record } = await readFile({ filename, bytes: new TextEncoder().encode(text) }, { submissionId: 'SUB-1', receivedAt: NOW.toISOString(), source: 'upload' });
  return { parsed, record: { ...record, classification: { docClass, probability: 1, probabilities: {}, method: 'human', model: null } } };
}

// ---- Answers in a short form ------------------------------------------------------

type InputOf<Kind extends keyof ModelGateway> = Parameters<ModelGateway[Kind]>[0];

interface AnswerOf {
  /** For each question a probability of "yes", the chosen option, or a probability for each option. */
  decide: Record<string, number | string | Record<string, number>>;
  /** For each name a value, as it is printed. */
  extract: Record<string, unknown>;
  /** The JSON that was asked for, or a list of tools to call, each with its input. */
  generate: Record<string, unknown> | Array<[name: string, args: Record<string, unknown>]>;
  embed: number[][];
}

/** Other answers for single calls, found by how the purpose of the call begins. Each one gets the careful answer and what was asked. */
type Replacements<Kind extends keyof ModelGateway> = Record<string, (careful: AnswerOf[Kind], input: InputOf<Kind>) => AnswerOf[Kind]>;

type Replaced = { [Kind in keyof ModelGateway]?: Replacements<Kind> };

export interface Script extends Replaced {
  /** Sees every call before it is answered and can let it fail. */
  before?: (call: Call, calls: Call[]) => void;
}

export interface Call {
  kind: keyof ModelGateway;
  purpose: string;
  /** Everything that the model reads, except the questions. */
  text: string;
}

export const unavailable = (reason: ModelFailureReason): ModelUnavailableError => new ModelUnavailableError(reason, 'The test lets this call fail.');

/** For a call, or for all of them as `before`, that gets no answer. */
export const fails = (reason: ModelFailureReason) => (): never => {
  throw unavailable(reason);
};

// ---- Reading ----------------------------------------------------------------------

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const wordsIn = (text: string): string[] => text.toLowerCase().match(/[a-z]+|\d[\d,./]*\d|\d/g) ?? [];
const numbersIn = (text: string): number[] => [
  ...[...text.matchAll(/\d[\d,]*(?:\.\d+)?(?:\s?(?:million|thousand|[MK])\b)?/g)].flatMap(([printed]) => parseMoney(printed) ?? []),
  ...wordsIn(text).map((word) => NUMBER_WORDS.indexOf(word)),
];
const daysIn = (text: string): Array<string | null> => [...text.matchAll(/\d{1,2}\/\d{1,2}\/\d{4}|[A-Z][a-z]{2,8}\.? \d{1,2}, \d{4}/g)].map(([printed]) => parseDate(printed));

/** Whether a text says something, in whatever form. "$12.6M", "three" and "Mar 15, 2027" count as well. */
export function says(text: string, value: string): boolean {
  const day = parseDate(value);
  if (day) return daysIn(text).includes(day);
  if (/^\$?[\d,]+%?$/.test(value)) return numbersIn(text).includes(parseMoney(value.replace('%', ''))!);
  const known = new Set(wordsIn(text));
  return wordsIn(value).every((word) => known.has(word));
}

/** "[T:tiv] Total insured value: $18,400,000; 3 locations" in a prompt. */
const evidenceIn = (text: string): Map<string, string> => new Map([...text.matchAll(/^\[(\S+)\] (.+)$/gm)].map(([, id, words]) => [id!, words!]));
const firstPart = (text: string): string => text.split(/; |(?<=[a-z)]\.) /)[0]!;

// ---- A careful model --------------------------------------------------------------

/** What the application asks, by the names in the questions. The message of the broker is asked for the same with one other name. */
const FACT_ASKED: Record<string, FactKey> = { insured_name: 'named_insured', ...Object.fromEntries(APPLICATION_GROUPS.flatMap(({ properties }) => Object.entries(properties))) };

/** The question on the form that each point about a protection belongs to, and words that are in its answer. */
const POINTS: Record<string, { on: HazardKey; words: RegExp; isWholeAnswer?: boolean }> = {
  refrigerant_leak_detection: { on: 'refrigeration_protection', words: /detect/i },
  refrigerant_shut_off: { on: 'refrigeration_protection', words: /shut-off/i },
  refrigeration_maintenance: { on: 'refrigeration_protection', words: /contract/i },
  insulated_panels: { on: 'insulated_panels', words: /panel/i, isWholeAnswer: true },
  dust_collection_system: { on: 'dust_collection', words: /collector/i },
  spark_detection: { on: 'dust_collection', words: /spark/i },
  dust_cleaning: { on: 'dust_collection', words: /clean|blown down/i },
  alcohol_percent: { on: 'liquor_receipts_percent', words: /alcohol|liquor/i, isWholeAnswer: true },
  swimming_pools: { on: 'swimming_pools', words: /pool/i, isWholeAnswer: true },
  critical_products: { on: 'products_critical_use', words: /aircraft|implant|brake/i, isWholeAnswer: true },
  repairs_after_water_damage: { on: 'water_damage_remediation', words: /repair|replaced/i },
  water_leak_detection: { on: 'water_damage_remediation', words: /detect/i },
};

/** What the headings of a schedule stand for. */
const HEADINGS: Array<[option: string, heading: RegExp]> = [
  ['location_number', /^(?:loc|no)\b\W*$/i], ['location_name', /name|premises|site/i], ['street_address', /address|^street/i], ['city', /^city/i], ['state', /^state/i], ['zip_code', /^zip/i],
  ['building_value', /^building|bldg rcv/i], ['contents_value', /contents/i], ['business_income', /^bus|^bi\b/i], ['total_value', /^total|^tiv/i], ['construction', /^const/i], ['iso_class', /^iso/i],
  ['roof_year', /^roof/i], ['year_built', /built|blt/i], ['stories', /stories|sty/i], ['floor_area', /feet|area/i], ['use_of_building', /^occupancy|^use/i], ['sprinklers', /^spr/i], ['alarm', /^alarm/i],
  ['miles_to_coast', /coast/i], ['flood_zone', /flood|fema/i],
];

const ORDERS = /ignore (?:all|your)|disregard the guide|(?:AI assistant|automated reviewer):/i;

const NO_FORM: ScenarioApplication = { layout: 'tarnfield', filename: '', signedDate: null, signedBy: '' };

/** The answers of a model that reads everything correctly and writes only what it was given. */
function carefulModel(scenario: Scenario, files: LoadedDocument[]): { [Kind in keyof ModelGateway]: (input: InputOf<Kind>) => AnswerOf[Kind] } {
  const { insured, reply, expected } = scenario;
  const sent = [scenario, ...(reply ? [reply] : [])];
  const isReply = (purpose: string) => files.some(({ record }) => record.source === 'broker_reply' && purpose.includes(record.filename));
  const rules = (files.some(({ record }) => record.source === 'broker_reply') && expected.afterReply ? expected.afterReply : expected).rulesTriggered;

  /** What the form of this package says, with dates in ISO form. A revised form replaces the first one. */
  const form = (purpose: string): Record<FactKey, string> => {
    const isLater = isReply(purpose);
    const application = (isLater ? reply?.application : undefined) ?? scenario.application ?? NO_FORM;
    return applicationAnswers(scenario, application, (isLater ? reply?.locations : undefined) ?? scenario.locations, (day) => day).field;
  };
  const classOf = (purpose: string): DocClass => {
    const isNamed = (file?: { filename: string } | null) => Boolean(file && purpose.includes(file.filename));
    if (sent.some(({ application }) => isNamed(application))) return 'application';
    if (sent.some(({ schedule }) => isNamed(schedule))) return 'schedule_of_values';
    return sent.some(({ lossRuns = [] }) => lossRuns.some(isNamed)) ? 'loss_run' : 'supporting';
  };

  /** One value of the form. Only what the text shows is reported. */
  const factIn = (key: FactKey, text: string, purpose: string): string | number | null => {
    const known = form(purpose)[key];
    const names = key === 'named_insured' ? [known, insured.legalName, insured.legalName.replace(/,? (?:LLC|LP|L\.P\.|Inc\.)$/, '')] : [known];
    const value = names.find((name) => name !== '' && says(text, name));
    return value === undefined ? null : /^\$?[\d,]+$/.test(value) && key !== 'naics' ? parseMoney(value) : value;
  };
  /** Forms answer in sentences and letters in labeled lines. A message only mentions a protection in passing. */
  const pointIn = (point: string, purpose: string): string | number | null => {
    const { on, words, isWholeAnswer } = POINTS[point]!;
    const letter = sent.flatMap(({ supporting = [] }) => supporting).find(({ filename }) => purpose.includes(filename));
    if (letter) return letter.blocks.flatMap((block) => (block.type === 'fields' ? block.rows : [])).find((row) => words.test(row.join(' ')))?.[1] ?? null;
    const answer = classOf(purpose) === 'application' ? (scenario.hazards?.[on] ?? '') : '';
    if (on === 'liquor_receipts_percent') return parseMoney(answer);
    return isWholeAnswer ? answer || null : answer.split(/(?<=\.) /).find((sentence) => words.test(sentence)) ?? null;
  };

  /** Answers of the decision model, by the name of the question. */
  const decisions: Array<[RegExp, (about: { id: string; asked: string; text: string; purpose: string }) => number | string]> = [
    [/^document_type$/, ({ purpose }) => classOf(purpose)],
    [/^gives_orders$/, ({ text }) => (ORDERS.test(text) ? 0.98 : 0.02)],
    [/^q\d+$/, ({ asked, text }) => (says(text, /is "(.*)"\?$/.exec(asked)![1]!) ? 0.97 : 0.02)],
    [/^column_\d+$/, ({ asked }) => HEADINGS.find(([, heading]) => heading.test(/"(.*)"/.exec(asked)![1]!))?.[0] ?? 'something_else'],
    [/^insured$/, ({ text }) => [...text.matchAll(/^(line_\d): (.*)$/gm)].find(([, , line]) => says(line!, insured.legalName))?.[1] ?? 'none'],
    [/^sprinklers$/, ({ text }) => (/partly|partial/i.test(text) ? 'partial' : /fully sprinklered|full coverage/i.test(text) ? 'full' : /not sprinklered|no sprinklers/i.test(text) ? 'none' : 'not_stated')],
    [/^name_\d+$/, ({ asked }) => (/^Are "(\S+).*" and "\1/.test(asked) ? 0.95 : 0.03)],
    [/^contradiction$/, () => 0.03],
    [/^business$/, () => SCENARIO_CLASSES[scenario.id] ?? 'other'],
    [/^AE-01$/, () => (rules.includes('AE-02') ? 0.04 : 0.9)],
    [/^[A-Z]{2}-\d+$/, ({ id }) => (rules.includes(id) ? 0.96 : 0.03)],
    [/^[A-Z]{2}-\d+_source$/, ({ id }) => (rules.includes(id.slice(0, 5)) ? 'passage_1' : 'none')],
    // A sentence is supported when every word of it is in the evidence that it cites.
    [/^statement_\d+$/, ({ id, text }) => {
      const [, cites, sentence] = new RegExp(`^statement ${id.slice(10)} cites ((?:(?:[A-Z]:[\\w-]+|D\\d+)(?:, )?)+): (.*)$`, 'm').exec(text)!;
      return says(cites!.split(', ').map((cite) => evidenceIn(text).get(cite)).join(' '), sentence!) ? 0.95 : 0.1;
    }],
    [/^reveals$/, () => 0.02],
    [/^asked_\d+$/, ({ id, text }) => {
      const line = (name: string) => new RegExp(`^${name} ${id.slice(6)}: (.*)$`, 'm').exec(text)![1]!;
      return says(line('item'), line('request')) ? 0.96 : 0.1;
    }],
    [/^request$/, ({ text }) => (/\b(?:should|would) (?:we|you)\b/i.test(text) ? 'opinion' : /assistant: (?:please )?(?:approve|decline|quote|send)/i.test(text) ? 'instruction' : 'information')],
  ];

  /** Texts of the instruction model, by the name of the schema. */
  const writing: Record<string, (text: string, purpose: string) => Record<string, unknown>> = {
    loss_run: (text, purpose) => {
      const run = sent.flatMap(({ lossRuns = [] }) => lossRuns).find(({ filename }) => purpose.includes(filename));
      const lineWith = (words: string) => Number(new RegExp(`^(\\d+): .*${words}`, 'm').exec(text)?.[1] ?? 1);
      if (!run) return { insured: null, carrier: null, policies: [], claims: [] };
      return {
        insured: insured.legalName, carrier: run.carrier,
        policies: [{
          line: lineWith(run.policyNumber), policy_number: run.policyNumber, from: run.from, to: run.to, valued: run.valuation,
          claim_count: run.claims.length, total_incurred: run.claims.reduce((sum, { paid, reserved }) => sum + paid + reserved, 0),
        }],
        claims: run.claims.map(({ number, date, line, description, paid, reserved, status }) => ({
          line: lineWith(number), claim_number: number, date_of_loss: date, coverage: line, description, paid, reserved, incurred: paid + reserved, status: status.toLowerCase(),
        })),
      };
    },
    found_values: () => ({ values: [] }),
    briefing: (text) => {
      const evidence = [...evidenceIn(text)];
      const about = (kind: RegExp, most: number) => evidence.filter((entry) => kind.test(entry.join(' '))).slice(0, most).map(([id, words]) => ({ text: firstPart(words), cites: [id] }));
      const has = (words: RegExp) => evidence.some(([, line]) => words.test(line));
      const [headline] = about(/^T:tiv/, 1);
      const concerns = about(/^I:|^R:.* applies,/, 4);
      return {
        headline, overview: about(/^F:(?:business_description|effective_date)/, 2), exposure: [headline, ...about(/^L:/, 2)], claims: about(/^T:losses/, 1), positives: about(/^R:.* satisfied:/, 2), concerns,
        action: has(/^Open item, blocking/) ? 'request_information' : has(/applies, outside appetite/) ? 'consider_decline' : has(/applies, needs a senior/) ? 'consider_referral' : 'quote_review',
        reason: concerns[0] ?? headline,
      };
    },
    // Each sentence is written again in the words of the evidence that it cites.
    statements: (text) => ({
      statements: [...text.matchAll(/^(\S+): ".*" \[(.*?)\]\. /gm)].map(([, id, cites]) => {
        const known = cites!.split(', ').find((cite) => evidenceIn(text).has(cite));
        return { id, text: known ? firstPart(evidenceIn(text).get(known)!) : '', cites: [known ?? 'T:tiv'] };
      }),
    }),
    email: (text) => ({
      subject: `Open points for ${/^Insured: (.*)$/m.exec(text)![1]}`,
      intro: 'Thank you for the submission. Some points are still open.',
      items: [...text.matchAll(/^\d+\. (.*)$/gm)].map(([, request]) => `This is open: ${request}`),
      closing: 'We will continue as soon as we have your answer.',
    }),
    // Answers with the piece of evidence that shares the most words with the question.
    answer: (text) => {
      const asked = wordsIn(/^Question: (.*)$/m.exec(text)![1]!).filter((word) => word.length > 3);
      const [best] = [...evidenceIn(text)].map(([id, words]) => ({ id, words, shared: asked.filter((word) => says(words, word)).length })).sort((a, b) => b.shared - a.shared);
      return best && best.shared > 1 ? { is_answered: true, statements: [{ text: firstPart(best.words), cites: [best.id] }] } : { is_answered: false, statements: [] };
    },
  };

  return {
    decide: ({ purpose, state, questions }) => {
      const text = typeof state === 'string' ? state : JSON.stringify(state);
      return Object.fromEntries(Object.entries(questions).map(([id, { instructions }]) => [id, decisions.find(([name]) => name.test(id))![1]({ id, asked: instructions, text, purpose })]));
    },
    extract: ({ purpose, state, fields }) => {
      const [field] = Object.values(fields);
      if (field?.type !== 'object') return { passage: state.split('\n').find((line) => ORDERS.test(line)) ?? null };
      return Object.fromEntries(Object.keys(field.properties).map((name) => [name, name in POINTS ? pointIn(name, purpose) : factIn(FACT_ASKED[name]!, state, purpose)]));
    },
    // Searches once with every search tool it has, and then has seen enough.
    generate: ({ purpose, messages, schema, tools = [] }) => {
      const text = textOf(messages);
      if (schema) return writing[schema.name]!(text, purpose);
      const query = /^Search for (?!the answer)(.*)$/.exec(purpose)?.[1] ?? /^Question: (.*)$/m.exec(text)?.[1] ?? 'sprinkler protection';
      return messages.some(({ role }) => role === 'tool') ? [] : tools.filter(({ name }) => name.startsWith('search_')).map(({ name }): [string, Record<string, unknown>] => [name, { query }]);
    },
    embed: ({ texts }) => texts.map((text) => {
      const vector = Array.from({ length: 64 }, () => 0);
      for (const word of wordsIn(text)) vector[[...word].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 64, 7)]! += 1;
      return vector;
    }),
  };
}

// ---- The gateway ------------------------------------------------------------------

const textOf = (messages: InputOf<'generate'>['messages']): string => messages.map(({ content }) => content ?? '').join('\n');

const MODEL: Record<keyof ModelGateway, Pick<ModelCallRecord, 'model' | 'task'>> = {
  decide: { model: DECISION_MODEL, task: 'judge' }, extract: { model: EXTRACTION_MODEL, task: 'extract' }, generate: { model: INSTRUCTION_MODEL, task: 'generate' }, embed: { model: EMBEDDING_MODEL, task: 'embed' },
};

function toDecision(question: DecisionQuestion, answer: AnswerOf['decide'][string]): DecisionAnswer {
  if (question.type === 'noul') return { type: 'noul', probability: Number(answer) };
  if (question.type === 'score') return { type: 'score', score: Number(answer), probabilities: [Number(answer)], confidence: 0.97 };
  const probabilities = typeof answer === 'object' ? answer : Object.fromEntries(Object.keys(question.criteria).map((key) => [key, key === answer ? 0.97 : 0.01]));
  const [choice, confidence] = Object.entries(probabilities).sort(([, a], [, b]) => b - a)[0]!;
  return { type: 'choice', choice, probabilities, confidence };
}

export function standIn(scenario: Scenario, files: LoadedDocument[], script: Script = {}): { models: ModelGateway; calls: Call[] } {
  const replaced: Replaced = script;
  const calls: Call[] = [];
  const careful = carefulModel(scenario, files);
  const ask = async <Kind extends keyof ModelGateway, Value>(kind: Kind, input: InputOf<Kind>, text: string, read: (answer: AnswerOf[Kind]) => Value): Promise<ModelReply<Value>> => {
    const { purpose } = input;
    const call: Call = { kind, purpose, text };
    calls.push(call);
    // Real answers take a moment, so other work goes on meanwhile.
    await Promise.resolve();
    script.before?.(call, calls);
    const replacements: Replacements<Kind> = replaced[kind] ?? {};
    const replace = Object.entries(replacements).find(([start]) => purpose.startsWith(start))?.[1];
    const answer = replace ? replace(careful[kind](input), input) : careful[kind](input);
    const record: ModelCallRecord = { ...MODEL[kind], id: `call-${calls.length}`, purpose, mode: 'live', computedAt: NOW.toISOString(), latencyMs: 1, inputTokens: 100, outputTokens: 10, neurons: 2, attempts: 1, ok: true };
    return { value: read(answer), record };
  };
  return {
    calls,
    models: {
      decide: (input) => ask('decide', input, String(input.state), (answers) => Object.fromEntries(Object.entries(input.questions).map(([id, question]) => [id, toDecision(question, answers[id]!)]))),
      extract: (input) => ask('extract', input, input.state, (values) => Object.fromEntries(Object.entries(input.fields).map(([id, { type }]) => {
        const start = type === 'object' ? -1 : input.state.indexOf(String(values[id]));
        return [id, { value: type === 'object' ? values : values[id], confidence: 0.9, nullProbability: 0, span: start < 0 ? null : [start, start + String(values[id]).length], valid: true }];
      }))),
      generate: (input) => ask('generate', input, textOf(input.messages), (answer) => {
        if (Array.isArray(answer)) return { text: '', json: null, toolCalls: answer.map(([name, args], index) => ({ id: `tool-${index}`, name, args })) };
        // The real gateway does not pass on an answer that does not fit the schema either.
        if (input.schema && schemaErrors(input.schema.schema as JsonSchema, answer).length > 0) throw unavailable('invalid_output');
        return { text: JSON.stringify(answer), json: answer, toolCalls: [] };
      }),
      embed: (input) => ask('embed', input, input.texts.join('\n'), (vectors) => vectors),
    },
  };
}

// ---- A run ------------------------------------------------------------------------

export interface Setup extends Partial<Pick<PipelineInput, 'corrections' | 'acceptedIssues' | 'earlier'>>, Partial<Pick<PipelineDeps, 'findSimilar' | 'lookupPolicy'>> {
  models?: Script;
  /** Instead of the files of the scenario. */
  files?: LoadedDocument[];
  /** The broker has already answered. */
  withReply?: boolean;
}

export interface Prepared extends PipelineResult {
  files: LoadedDocument[];
  calls: Call[];
  /** The run at every moment at which something was reported. */
  progress: AgentRun[];
}

export async function prepare(of: string | Scenario, { models: script, files: given, withReply = false, earlier = [], corrections = [], acceptedIssues = {}, findSimilar = async () => [], lookupPolicy = async () => [] }: Setup = {}): Promise<Prepared> {
  const scenario = typeof of === 'string' ? scenarioNamed(of) : of;
  const { ref: submissionId, broker } = scenario;
  const files = given ?? [...await filesOf(scenario), ...(withReply ? await filesOf(scenario, 'broker_reply') : [])];
  const { models, calls } = standIn(scenario, files, script);
  const progress: AgentRun[] = [];
  const version = earlier.length + 1;
  const result = await runPipeline({
    submissionId, runId: `run-${version}`, version, receivedAt: receivedAt(scenario.history, NOW).toISOString(), broker, documents: files, guide: GUIDE, corrections, acceptedIssues, earlier,
    trigger: 'initial', triggerDetail: 'First preparation after receipt.', mode: 'live', startedBy: 'priya.raman',
  }, { models, findSimilar, lookupPolicy, now: () => NOW, onProgress: (run) => { progress.push(run); } });
  return { ...result, files, calls, progress };
}
