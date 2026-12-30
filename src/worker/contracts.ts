/**
 * Contracts between server modules. Types only.
 *
 *   documents/  bytes -> ParsedDocument, tables, grounding, search
 *   analysis/   pure, deterministic insurance logic (no AI, no I/O)
 *   ai/         model gateway: budget, cache, retries, timeouts
 *   agents/     the seven agents and the orchestrator
 *   workspace/  Durable Object: persistence, permissions, audit chain, API
 *   ../synthetic  fictional submissions and the documents that carry them
 */
import type {
  AgentRun, Analysis, BusinessClassification, DocClass, DocClassification, DocKind, DocumentRecord, DuplicateCandidate, ExposureTotals,
  Fact, FactCorrection, GuideSearchHit, GuideVersion, Issue, IssueResolution, LocationRow, LossHistory, Message, ModelCallRecord,
  ParsedDocument, PolicyMatch, RunMode, RunTrigger, SourceRef,
} from '../shared/domain';
import type { OcrLayer } from '../shared/ocr';

export type { OcrLayer };

// ---------------------------------------------------------------------------
// documents/
// ---------------------------------------------------------------------------

export interface ParseInput {
  filename: string;
  mime?: string;
  bytes: Uint8Array;
  ocr?: OcrLayer;
}

export type ParseErrorCode = 'unsupported_type' | 'too_large' | 'empty' | 'encrypted' | 'malformed' | 'too_many_pages' | 'too_many_cells';

export type ParseResult =
  | { ok: true; kind: DocKind; mime: string; doc: ParsedDocument }
  | { ok: false; kind: DocKind | null; code: ParseErrorCode; message: string };

/** A parsed document together with its record. This is what agents work with. */
export interface LoadedDocument {
  record: DocumentRecord;
  parsed: ParsedDocument;
}

export interface TableCell {
  text: string;
  /** Number for numeric cells, ISO date for date cells, otherwise the text. */
  value: string | number | null;
  ref: SourceRef;
}

export interface ExtractedTable {
  docId: string;
  /** Text printed just above the table, if any. */
  title: string | null;
  /** Human-readable position, e.g. "Sheet 'SOV', rows 5 to 8" or "Page 2". */
  where: string;
  columns: Array<{ index: number; header: string }>;
  rows: Array<{ cells: Array<TableCell | null>; ref: SourceRef }>;
  /** A row labeled total, kept apart so it is never counted as data. */
  totals: { cells: Array<TableCell | null>; ref: SourceRef } | null;
}

export interface SearchHit {
  ref: SourceRef;
  score: number;
  text: string;
}

export interface DocumentsModule {
  parseDocument(input: ParseInput): Promise<ParseResult>;
  /** Builds the canonical document for an email body so that emails can be cited like any other source. */
  parseEmail(message: Pick<Message, 'from' | 'to' | 'subject' | 'body' | 'at'>): ParsedDocument;
  extractTables(doc: LoadedDocument): ExtractedTable[];
  /** Finds verbatim text, tolerating whitespace and column gaps. `nearLabel` picks between repeated matches. */
  groundQuote(doc: LoadedDocument, quote: string, opts?: { nearLabel?: string | string[]; hintStart?: number }): SourceRef | null;
  refForSpan(doc: LoadedDocument, start: number, end: number): SourceRef;
  searchDocument(doc: LoadedDocument, query: string, limit?: number): SearchHit[];
  sha256Hex(data: Uint8Array | string): Promise<string>;
}

// ---------------------------------------------------------------------------
// analysis/
// ---------------------------------------------------------------------------

/** Everything the deterministic checks need. Built up by the agents. */
export interface CaseFile {
  submissionId: string;
  broker: string;
  receivedAt: string;
  documents: Array<{ id: string; filename: string; docClass: DocClass | null; sha256: string }>;
  businessClass: BusinessClassification | null;
  facts: Fact[];
  locations: LocationRow[];
  losses: LossHistory;
  totals: ExposureTotals;
  duplicates: DuplicateCandidate[];
  policyMatches: PolicyMatch[];
}

// ---------------------------------------------------------------------------
// ai/
// ---------------------------------------------------------------------------

export type DecisionQuestion =
  | { type: 'noul'; instructions: string; criteria?: { true?: string; false?: string } }
  | { type: 'choice'; instructions: string; criteria: Record<string, string | null> }
  | { type: 'score'; instructions: string; criteria: string[] };

export type DecisionAnswer =
  | { type: 'noul'; probability: number }
  | { type: 'choice'; choice: string; probabilities: Record<string, number>; confidence: number }
  | { type: 'score'; score: number; probabilities: number[]; confidence: number };

export type ExtractField =
  | { type: 'text'; instructions?: string }
  | { type: 'number'; instructions?: string; unit?: string; integer?: boolean }
  | { type: 'boolean'; instructions?: string }
  | { type: 'object'; instructions?: string; properties: Record<string, { type: 'text' | 'number' | 'boolean' }> };

export interface ExtractAnswer {
  value: unknown;
  /** Probability of the returned value, including a returned null. */
  confidence: number | null;
  /** Probability that the field is absent from the source. */
  nullProbability: number | null;
  /** Character offsets into the supplied state, when the model could place the value uniquely. */
  span: [number, number] | null;
  valid: boolean;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export type ChatMessage =
  | { role: 'system' | 'user' | 'assistant'; content: string }
  | { role: 'assistant'; content: string | null; toolCalls: ToolCall[] }
  | { role: 'tool'; toolCallId: string; name: string; content: string };

export interface ModelReply<T> {
  value: T;
  record: ModelCallRecord;
}

export type ModelFailureReason = 'outage' | 'budget' | 'timeout' | 'invalid_output' | 'error';

/** With `provider: 'replay'` there is no model at all: answers come from the store, and one that is missing fails as an outage. */
export interface ModelGateway {
  /** Typed decisions with calibrated probabilities. */
  decide(input: { purpose: string; state: string | object; questions: Record<string, DecisionQuestion> }): Promise<ModelReply<Record<string, DecisionAnswer>>>;
  /** Typed values copied out of the source text. */
  extract(input: { purpose: string; state: string; fields: Record<string, ExtractField> }): Promise<ModelReply<Record<string, ExtractAnswer>>>;
  /** Instruction-following generation, optionally with a JSON schema or tools. */
  generate(input: {
    purpose: string;
    messages: ChatMessage[];
    schema?: { name: string; schema: Record<string, unknown> };
    tools?: ToolDefinition[];
    maxTokens: number;
    temperature?: number;
  }): Promise<ModelReply<{ text: string; json: unknown; toolCalls: ToolCall[] }>>;
  embed(input: { purpose: string; texts: string[]; dimensions?: number }): Promise<ModelReply<number[][]>>;
}

/**
 * Genuine model answers, found again by the exact input. Backed by D1 in production and by
 * scripts/lib/recordings.ts when the seed is built.
 *
 * The seed is dated relative to the day a workspace is opened. A prompt that mentioned today, the
 * day an email arrived or an internal id would never match an earlier answer, so prompts hold only
 * what is in the documents, the guide and the case.
 */
export interface InferenceStore {
  get(key: string): Promise<CachedInference | null>;
  getMany?(keys: string[]): Promise<Map<string, CachedInference>>;
  put(key: string, value: CachedInference): Promise<void>;
  /** Neurons used today. */
  usage(): Promise<UsageLimits>;
  addUsage(neurons: number): Promise<void>;
}

/** Neurons for one workspace, for the network it is used from and for everyone. Scripts have no network. */
export interface UsageLimits {
  workspace: number;
  network?: number;
  global: number;
}

export interface CachedInference {
  model: string;
  /** Raw provider response. */
  output: unknown;
  inputTokens: number;
  outputTokens: number;
  neurons: number;
  latencyMs: number;
  computedAt: string;
}

// ---------------------------------------------------------------------------
// agents/
// ---------------------------------------------------------------------------

export interface PipelineInput {
  submissionId: string;
  runId: string;
  version: number;
  receivedAt: string;
  broker: { company: string; contact: string; email: string };
  /** Includes inbound emails as documents of kind "email". */
  documents: LoadedDocument[];
  guide: GuideVersion;
  corrections: FactCorrection[];
  /** Issues a person has accepted, by issue id. */
  acceptedIssues: Record<string, IssueResolution>;
  /** All earlier versions of the analysis, oldest first. Locations and claims keep the ids they had there, because corrections refer to them. */
  earlier: Analysis[];
  trigger: RunTrigger;
  triggerDetail: string;
  mode: RunMode;
  startedBy: string;
}

export interface PipelineDeps {
  models: ModelGateway;
  findSimilar(query: { insured: string; addresses: string[]; effectiveDate: string | null; docHashes: string[] }): Promise<DuplicateCandidate[]>;
  /** Null when the policy system does not answer. */
  lookupPolicy(query: { insured: string; address: string | null }): Promise<PolicyMatch[] | null>;
  onProgress(run: AgentRun): void | Promise<void>;
  now(): Date;
}

export interface PipelineResult {
  analysis: Analysis;
  run: AgentRun;
  /** New or updated classifications by document id. */
  classifications: Record<string, DocClassification>;
}

export interface QuestionInput {
  question: string;
  analysis: Analysis;
  previous: Analysis | null;
  documents: LoadedDocument[];
  guide: GuideVersion;
  /** Plain-text account of what changed from each version to the next, oldest first. Null when there is only one. */
  changeSummary: string | null;
}

export interface QuestionAnswer {
  answered: boolean;
  /** Each paragraph lists the ids it relies on. */
  statements: Array<{ text: string; cites: string[] }>;
  sources: Array<{ id: string; label: string; ref: SourceRef | null; ruleId?: string }>;
  toolCalls: Array<{ tool: string; input: string; output: string }>;
  model: string;
  modelCalls: ModelCallRecord[];
}

export interface GuideSearch {
  /** The best match first. */
  hits: GuideSearchHit[];
  /** The embedding model. Null when it did not answer, so that only keywords counted. */
  model: string | null;
}

export interface AgentsModule {
  runPipeline(input: PipelineInput, deps: PipelineDeps): Promise<PipelineResult>;
  answerQuestion(input: QuestionInput, deps: Pick<PipelineDeps, 'models'>): Promise<QuestionAnswer>;
  searchGuide(query: string, guide: GuideVersion, deps: Pick<PipelineDeps, 'models'>): Promise<GuideSearch>;
}

/** Helper type for issue lists that travel with their origin. */
export type OpenIssue = Issue & { status: 'open' };
