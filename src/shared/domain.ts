/**
 * Tarnfield Underwriting Intelligence: domain model.
 *
 * This file is the contract between the document parsers, the agents, the
 * workspace API and the user interface. It contains types only.
 *
 * Three rules shape everything here:
 *  1. Every extracted value carries a `SourceRef` back to the document it came from.
 *  2. AI output is a proposal. Only a `Decision`, created by a named human, is an outcome.
 *  3. Nothing is overwritten. Analyses are immutable versions, corrections and events are append-only.
 */

// ---------------------------------------------------------------------------
// People and roles
// ---------------------------------------------------------------------------

export type Role = 'assistant' | 'underwriter' | 'senior_underwriter' | 'compliance';

export interface Person {
  id: string;
  name: string;
  role: Role;
  title: string;
  initials: string;
  /** Maximum total insured value this person may decide on. Null means no underwriting authority. */
  authorityLimit: number | null;
  /** True for the four identities a reviewer can switch into. */
  isPersona?: boolean;
}

// ---------------------------------------------------------------------------
// Documents and evidence
// ---------------------------------------------------------------------------

export type DocKind = 'pdf' | 'xlsx' | 'csv' | 'txt' | 'email';

export type DocClass =
  | 'application'
  | 'schedule_of_values'
  | 'loss_run'
  | 'broker_correspondence'
  | 'supporting'
  | 'unrelated';

/** [x0, y0, x1, y1] as fractions of the page, origin top-left. */
export type BBox = [number, number, number, number];

export interface PageInfo {
  page: number;
  /** Page size in PDF points. */
  width: number;
  height: number;
}

/** One visual line of text on a PDF page (or one line of a text file, without bbox). */
export interface TextLine {
  id: string;
  page: number;
  text: string;
  /** Offsets into ParsedDocument.text. */
  start: number;
  end: number;
  bbox: BBox | null;
  /** Horizontal segments of the line (table cells), used for column reconstruction and tight highlights. */
  segments?: Array<{ text: string; start: number; end: number; bbox: BBox }>;
}

export interface SheetCell {
  /** A1-style address. */
  a: string;
  r: number;
  c: number;
  v: string | number | boolean | null;
  /** Text as displayed in the spreadsheet. */
  w: string;
  /** Formula, without the leading equals sign. */
  f?: string;
  /** Offsets into ParsedDocument.text, when the cell is part of the canonical text. */
  start?: number;
  end?: number;
  bold?: boolean;
}

export interface SheetData {
  name: string;
  rowCount: number;
  colCount: number;
  cells: SheetCell[];
  merges?: string[];
  /** Column widths in characters. */
  colWidths?: number[];
}

export type TextQuality = 'native' | 'ocr' | 'unreadable';

export interface ParsedDocument {
  /** Canonical text. Every model reads this and every citation offset refers to it. */
  text: string;
  quality: TextQuality;
  pages?: PageInfo[];
  lines?: TextLine[];
  sheets?: SheetData[];
  warnings: string[];
}

export type DocSource = 'original' | 'broker_reply' | 'upload';

export interface DocClassification {
  docClass: DocClass;
  probability: number;
  probabilities: Partial<Record<DocClass, number>>;
  method: 'model' | 'heuristic' | 'human';
  model: string | null;
  /** Probability that the document contains text addressed to an automated reviewer. */
  embeddedInstructionProbability?: number;
}

export interface DocumentRecord {
  id: string;
  submissionId: string;
  filename: string;
  mime: string;
  kind: DocKind;
  bytes: number;
  sha256: string;
  receivedAt: string;
  source: DocSource;
  /** Correspondence message that carried this document. */
  messageId: string | null;
  classification: DocClassification | null;
  parseStatus: 'pending' | 'parsed' | 'failed';
  parseError?: string;
  pageCount?: number;
  textQuality?: TextQuality;
  /** Where the original file can be fetched by the browser. */
  url: string;
}

/** A pointer to exactly where a value was found. */
export interface SourceRef {
  docId: string;
  filename: string;
  kind: DocKind;
  /** Verbatim text from the document. */
  quote: string;
  // PDF and text
  page?: number;
  lineIds?: string[];
  bboxes?: BBox[];
  // Spreadsheets
  sheet?: string;
  /** Cell or range, e.g. "F7" or "F4:F7". */
  cell?: string;
  row?: number;
  // Offsets into ParsedDocument.text
  start?: number;
  end?: number;
}

// ---------------------------------------------------------------------------
// Extracted facts
// ---------------------------------------------------------------------------

export type FactKey =
  // Insured
  | 'named_insured'
  | 'mailing_address'
  | 'entity_type'
  | 'year_established'
  | 'business_description'
  | 'naics'
  | 'annual_revenue'
  | 'annual_payroll'
  | 'employees'
  | 'insured_contact'
  // Broker
  | 'broker_company'
  | 'broker_contact'
  | 'broker_email'
  // Coverage
  | 'coverage_lines'
  | 'effective_date'
  | 'expiration_date'
  | 'property_valuation'
  | 'property_deductible'
  | 'gl_each_occurrence'
  | 'gl_general_aggregate'
  | 'current_carrier'
  // Exposure as declared on the application
  | 'declared_tiv'
  | 'declared_location_count'
  | 'declared_sprinklers'
  | 'declared_alarm'
  // Loss declarations
  | 'declared_losses'
  | 'declared_open_claims'
  // Signature
  | 'application_signed_date'
  // Special hazards (only when relevant to the class of business)
  | 'refrigeration_protection'
  | 'insulated_panels'
  | 'dust_collection'
  | 'liquor_receipts_percent'
  | 'swimming_pools'
  | 'products_critical_use'
  | 'water_damage_remediation';

export type FactGroup = 'insured' | 'broker' | 'coverage' | 'exposure' | 'losses' | 'hazards';

export type FactValueType = 'text' | 'money' | 'date' | 'count' | 'percent' | 'boolean';

export type FactValue = string | number | boolean | null;

export type FactStatus =
  /** Found and grounded in a document. */
  | 'found'
  /** Looked for and not found. Never guessed. */
  | 'missing'
  /** Found, but the model or the scan was not confident. */
  | 'uncertain'
  /** Two documents disagree. */
  | 'conflict'
  /** A named person replaced the extracted value. */
  | 'corrected';

export type EvidenceQuality = 'high' | 'medium' | 'low';

export type ExtractionMethod =
  | 'extraction_model'
  | 'language_model'
  | 'spreadsheet_parser'
  /** Printed next to its label. No model found it. */
  | 'form_layout'
  | 'arithmetic'
  | 'human';

export interface FactAlternate {
  value: FactValue;
  display: string;
  source: SourceRef;
  confidence: number | null;
}

export interface FactCorrection {
  id: string;
  factId: string;
  previousValue: FactValue;
  previousDisplay: string;
  newValue: FactValue;
  newDisplay: string;
  reason: string;
  by: string;
  byName: string;
  at: string;
}

export interface Fact {
  /** Stable across analysis versions. For scalar facts this is the key. */
  id: string;
  key: FactKey;
  label: string;
  group: FactGroup;
  valueType: FactValueType;
  value: FactValue;
  /** Formatted for people, e.g. "$18,400,000" or "March 1, 2027". */
  display: string;
  status: FactStatus;
  /** Model probability between 0 and 1. Null when the value is deterministic or missing. */
  confidence: number | null;
  quality: EvidenceQuality;
  sources: SourceRef[];
  /** Values for the same fact seen elsewhere, whether or not they agree. */
  alternates: FactAlternate[];
  /** Parts of the question that no document answers, for example "automatic shut-off". */
  openParts?: string[];
  method: ExtractionMethod;
  model: string | null;
  /** The value as originally extracted, kept when a person corrects it. */
  original?: { value: FactValue; display: string; sources: SourceRef[]; confidence: number | null };
  correction?: FactCorrection;
}

export type LocationField =
  | 'name'
  | 'address'
  | 'building'
  | 'contents'
  | 'businessIncome'
  | 'statedTotal'
  | 'construction'
  | 'yearBuilt'
  | 'stories'
  | 'squareFeet'
  | 'occupancy'
  | 'sprinklers'
  | 'alarm'
  | 'coastMiles'
  | 'floodZone'
  | 'roofYear';

export interface LocationRow {
  /** Stable id, e.g. "loc-1". */
  id: string;
  number: number;
  name: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  building: number | null;
  contents: number | null;
  businessIncome: number | null;
  /** Total printed in the schedule for this row, if any. */
  statedTotal: number | null;
  /** building + contents + businessIncome, computed. */
  computedTotal: number;
  construction: string | null;
  /** ISO construction class 1 (frame) to 6 (fire resistive), when it can be derived. */
  isoClass: 1 | 2 | 3 | 4 | 5 | 6 | null;
  yearBuilt: number | null;
  stories: number | null;
  squareFeet: number | null;
  occupancy: string | null;
  sprinklers: 'full' | 'partial' | 'none' | null;
  alarm: string | null;
  coastMiles: number | null;
  floodZone: string | null;
  roofYear: number | null;
  sources: Partial<Record<LocationField, SourceRef>>;
  confidence: number | null;
}

export interface ClaimRow {
  id: string;
  claimNumber: string | null;
  /** ISO date. */
  dateOfLoss: string | null;
  line: string | null;
  description: string | null;
  /** Normalized cause such as "water damage", "fire", "slip and fall". */
  cause: string | null;
  paid: number | null;
  reserved: number | null;
  incurred: number | null;
  status: 'open' | 'closed' | null;
  carrier: string | null;
  source: SourceRef;
  /** True when every number was matched back to the printed line. */
  verified: boolean;
}

export interface LossPeriod {
  carrier: string | null;
  policyNumber: string | null;
  from: string | null;
  to: string | null;
  valuationDate: string | null;
  /** Totals printed on the loss run, used to cross-check the rows. */
  printedCount: number | null;
  printedIncurred: number | null;
  source: SourceRef;
}

export interface LossStats {
  claimCount: number;
  fiveYearCount: number;
  totalIncurred: number;
  fiveYearIncurred: number;
  totalPaid: number;
  openCount: number;
  openReserve: number;
  largest: { claimId: string; incurred: number; description: string | null } | null;
  /** Policy years with loss experience inside the five-year look-back. */
  yearsCovered: number;
  /** Calendar gaps inside the look-back, e.g. "Mar 2024 to Nov 2026". */
  gaps: Array<{ from: string; to: string; label: string }>;
  /** Most recent valuation date across loss runs. */
  latestValuation: string | null;
}

export interface LossHistory {
  claims: ClaimRow[];
  periods: LossPeriod[];
  stats: LossStats;
}

export interface ExposureTotals {
  /** Sum of computed location totals. Null when there is no usable schedule. */
  scheduleTiv: number | null;
  /** Grand total printed in the schedule, if any. */
  scheduleStatedTiv: number | null;
  /** Total declared on the application. */
  declaredTiv: number | null;
  /** Figure the rest of the analysis uses: the schedule sum when available, otherwise the declared figure. */
  tiv: number | null;
  building: number | null;
  contents: number | null;
  businessIncome: number | null;
  locationCount: number;
  largestLocation: { id: string; name: string; total: number } | null;
  states: string[];
  tivSource: SourceRef[];
}

// ---------------------------------------------------------------------------
// Issues
// ---------------------------------------------------------------------------

export type IssueKind =
  /** Something required was not supplied. */
  | 'missing'
  /** Two sources disagree. */
  | 'conflict'
  /** Present but ambiguous, low confidence or unreadable. */
  | 'uncertain'
  /** Complete, but a person should look at it (open claim, possible duplicate, embedded instructions). */
  | 'attention';

export type IssueSeverity =
  /** No recommendation other than "request information" is allowed while open. */
  | 'blocking'
  | 'material'
  | 'minor';

export interface IssueValue {
  label: string;
  display: string;
  value: FactValue;
  source: SourceRef | null;
}

export interface IssueResolution {
  how: 'new_evidence' | 'correction' | 'accepted';
  by: string | null;
  byName: string | null;
  at: string;
  note: string;
}

export interface Issue {
  /** Deterministic and stable across versions, e.g. "missing:loss_runs". */
  id: string;
  /** Machine code shared by issues of the same type, e.g. "loss_runs_incomplete". */
  code: string;
  kind: IssueKind;
  severity: IssueSeverity;
  title: string;
  detail: string;
  /** Competing values, for conflicts. */
  values: IssueValue[];
  evidence: SourceRef[];
  ruleIds: string[];
  /** Broker-safe wording of what is needed. Null when the issue is internal. */
  brokerAsk: string | null;
  status: 'open' | 'resolved' | 'accepted';
  resolution?: IssueResolution;
  detectedBy: 'deterministic' | 'model';
  model?: string;
  probability?: number;
}

// ---------------------------------------------------------------------------
// Appetite guide
// ---------------------------------------------------------------------------

export type RuleEffect =
  /** Outside appetite: suggest considering decline. */
  | 'decline'
  /** Needs a higher authority. */
  | 'refer'
  /** More information is required before review. */
  | 'information'
  /** Acceptable with a stated condition; does not change the suggested action. */
  | 'condition'
  /** Confirms the risk is inside appetite. */
  | 'eligible';

export type RuleSectionId = 'eligibility' | 'property' | 'catastrophe' | 'liability' | 'losses' | 'submission' | 'governance';

/** Deterministic check, evaluated in code with parameters owned by the guide version. */
export interface RuleCheck {
  id: string;
  params: Record<string, number | string | string[]>;
}

export interface GuideRule {
  id: string;
  section: RuleSectionId;
  title: string;
  /** Plain-English policy text. This is what retrieval searches and what people read. */
  text: string;
  effect: RuleEffect;
  /** Who may decide when the rule is triggered. */
  authority?: Role;
  evaluation: 'deterministic' | 'judgement' | 'reference';
  check?: RuleCheck;
  /** Yes/no question put to the decision model for judgement rules. "Yes" means the rule is triggered. */
  question?: string;
  /** Terms that help keyword retrieval. */
  keywords: string[];
}

export interface GuideVersion {
  version: string;
  title: string;
  effectiveFrom: string;
  publishedAt: string;
  publishedBy: string;
  changeNote: string;
  rules: GuideRule[];
  /** SHA-256 of the canonical rules JSON, so a decision can prove which text it used. */
  contentHash: string;
}

export interface GuideSearchHit {
  ruleId: string;
  score: number;
  semanticScore: number;
  keywordScore: number;
}

export type RuleOutcome = 'triggered' | 'satisfied' | 'undetermined' | 'not_applicable';

export interface RuleFinding {
  ruleId: string;
  guideVersion: string;
  title: string;
  section: RuleSectionId;
  effect: RuleEffect;
  outcome: RuleOutcome;
  explanation: string;
  method: 'deterministic' | 'model_judgement';
  /** Set when the check did not take place, because no model answered or a document could not be read. */
  isUnchecked?: true;
  /** Decision-model probability that the rule is triggered, for judgement rules. */
  probability?: number;
  model?: string;
  /** Retrieval score that surfaced the rule, when it was found by search. */
  retrievalScore?: number;
  /** Numbers compared, for deterministic rules, e.g. { "Total insured value": "$22.2M", "Limit": "$20.0M" }. */
  inputs?: Record<string, string>;
  evidence: SourceRef[];
  factIds: string[];
}

// ---------------------------------------------------------------------------
// Briefing, recommendation and verification
// ---------------------------------------------------------------------------

export type SuggestedAction = 'quote_review' | 'consider_referral' | 'consider_decline' | 'request_information';

/** Citation targets use typed ids: "F:named_insured", "L:loc-2", "C:claim-1", "I:missing:loss_runs", "R:PR-01", "T:tiv". */
export type CiteId = string;

export interface CitedStatement {
  id: string;
  text: string;
  cites: CiteId[];
  verification: 'supported' | 'weak' | 'unchecked';
  /** Decision-model probability that the cited evidence supports the statement. */
  supportProbability?: number;
}

export interface Briefing {
  headline: string;
  overview: CitedStatement[];
  exposure: CitedStatement[];
  claims: CitedStatement[];
  positives: CitedStatement[];
  concerns: CitedStatement[];
}

export interface Recommendation {
  action: SuggestedAction;
  /** One sentence shown next to the suggestion. */
  summary: string;
  rationale: CitedStatement[];
  /** Minimum role able to make a final quote or decline decision on this file. */
  requiredAuthority: Role;
  /** Action allowed by the deterministic policy, given open issues and triggered rules. */
  policyAction: SuggestedAction;
  /** Action the language model proposed before verification. */
  modelAction: SuggestedAction | null;
  /** False when verification replaced the model's proposal. */
  modelAgreed: boolean;
  /** What would move the file forward. */
  nextSteps: string[];
}

export interface VerificationCheck {
  id: string;
  label: string;
  status: 'pass' | 'fail' | 'repaired' | 'warning';
  detail: string;
}

export interface VerificationReport {
  status: 'passed' | 'passed_with_repairs' | 'failed';
  statementsChecked: number;
  statementsSupported: number;
  statementsRemoved: Array<{ text: string; reason: string }>;
  repairRounds: number;
  checks: VerificationCheck[];
}

/** "standard_text" is wording from the checks themselves, used when no model could write or check the letter. */
export type LetterOrigin = 'model' | 'standard_text' | 'human';

export interface BrokerDraft {
  subject: string;
  body: string;
  /** Issue ids covered by the draft. */
  issueIds: string[];
  generatedBy: LetterOrigin;
  model: string | null;
  verification: { status: 'passed' | 'repaired' | 'failed'; notes: string[] };
}

// ---------------------------------------------------------------------------
// Agent execution records
// ---------------------------------------------------------------------------

export type AgentId =
  | 'intake'
  | 'extraction'
  | 'reconciliation'
  | 'appetite'
  | 'briefing'
  | 'broker'
  | 'verification';

export type ToolName =
  | 'read_document'
  | 'search_document'
  | 'extract_spreadsheet_rows'
  | 'search_appetite_guide'
  | 'calculate_total_insured_value'
  | 'calculate_loss_statistics'
  | 'check_required_documents'
  | 'compare_cross_document_facts'
  | 'lookup_existing_policy'
  | 'find_similar_submissions'
  | 'retrieve_authority_limits'
  | 'draft_broker_response'
  | 'validate_evidence';

export interface ToolCallRecord {
  id: string;
  tool: ToolName;
  /** Whether the language model chose to call the tool or the agent's code did. */
  initiatedBy: 'model' | 'agent';
  input: string;
  output: string;
  ok: boolean;
  durationMs: number;
}

export type ModelTask = 'classify' | 'extract' | 'generate' | 'judge' | 'embed';

export interface ModelCallRecord {
  id: string;
  model: string;
  task: ModelTask;
  purpose: string;
  /** "cached" means a genuine earlier inference with identical input was reused. */
  mode: 'live' | 'cached';
  /** When the inference actually ran. */
  computedAt: string;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  /** Workers AI compute units. Zero when served from cache. */
  neurons: number;
  attempts: number;
  ok: boolean;
  error?: string;
}

export type StepStatus = 'queued' | 'running' | 'complete' | 'failed' | 'skipped';

export interface AgentStep {
  id: string;
  agent: AgentId;
  status: StepStatus;
  startedAt: string | null;
  endedAt: string | null;
  durationMs: number | null;
  /** Short, evidence-backed description of the outcome. Not model reasoning. */
  summary: string;
  /** What this agent passed to the next one. */
  handoff: string;
  evidenceCount: number;
  toolCalls: ToolCallRecord[];
  modelCalls: ModelCallRecord[];
  error?: string;
}

export type RunMode =
  /** Every model call is executed now. */
  | 'live'
  /** Reuse an earlier identical inference when one exists. */
  | 'auto';

export type RunTrigger =
  | 'initial'
  | 'rerun'
  | 'new_documents'
  | 'correction'
  | 'guide_change'
  | 'issue_accepted';

export interface AgentRun {
  id: string;
  submissionId: string;
  analysisVersion: number;
  trigger: RunTrigger;
  triggerDetail: string;
  mode: RunMode;
  status: 'queued' | 'running' | 'complete' | 'partial' | 'failed';
  startedAt: string;
  endedAt: string | null;
  durationMs: number | null;
  startedBy: string;
  steps: AgentStep[];
  totals: { modelCalls: number; cachedCalls: number; toolCalls: number; inputTokens: number; outputTokens: number; neurons: number };
  error?: string;
}

// ---------------------------------------------------------------------------
// Analysis: one immutable version of what the system knew and suggested
// ---------------------------------------------------------------------------

export interface Analysis {
  id: string;
  submissionId: string;
  version: number;
  createdAt: string;
  trigger: RunTrigger;
  triggerDetail: string;
  guideVersion: string;
  /** "partial" means one or more AI steps failed; extracted evidence is still available. */
  status: 'complete' | 'partial' | 'failed';
  documentIds: string[];
  businessClass: BusinessClassification | null;
  facts: Fact[];
  locations: LocationRow[];
  losses: LossHistory;
  totals: ExposureTotals;
  issues: Issue[];
  rules: RuleFinding[];
  briefing: Briefing | null;
  recommendation: Recommendation | null;
  verification: VerificationReport | null;
  brokerDraft: BrokerDraft | null;
  duplicates: DuplicateCandidate[];
  policyMatches: PolicyMatch[];
  runId: string;
}

/** Class of business chosen by the decision model. Several rules only apply to some classes. */
export interface BusinessClassification {
  value: string;
  label: string;
  probability: number;
  /** Other classes that the model does not rule out, the most likely one first. */
  alternatives: Array<{ value: string; probability: number }>;
  model: string;
}

export interface DuplicateCandidate {
  submissionId: string;
  insured: string;
  broker: string;
  score: number;
  /** Plain-language reasons, e.g. "Same normalized insured name". */
  reasons: string[];
}

export interface PolicyMatch {
  recordId: string;
  insured: string;
  score: number;
  status: string;
  summary: string;
}

// ---------------------------------------------------------------------------
// "What changed?"
// ---------------------------------------------------------------------------

export interface ValueChange {
  id: string;
  label: string;
  group: 'fact' | 'location' | 'claim' | 'total';
  previous: string | null;
  updated: string | null;
  sourceOfChange: { kind: 'document' | 'correction' | 'reprocessing'; label: string; ref: SourceRef | null; by?: string };
}

export interface ChangeSet {
  submissionId: string;
  fromVersion: number;
  toVersion: number;
  trigger: RunTrigger;
  triggerDetail: string;
  at: string;
  headline: string;
  /** A step of the later version failed. What is gone from it was then not read, which does not mean that it was withdrawn. */
  isIncomplete: boolean;
  newDocuments: Array<{ docId: string; filename: string; docClass: DocClass | null }>;
  values: ValueChange[];
  issuesResolved: Issue[];
  issuesOpened: Issue[];
  issuesRemaining: Issue[];
  rulesTriggered: RuleFinding[];
  rulesCleared: RuleFinding[];
  action: { previous: SuggestedAction | null; updated: SuggestedAction | null; changed: boolean };
  authority: { previous: Role | null; updated: Role | null; changed: boolean };
  remainingHumanActions: string[];
}

// ---------------------------------------------------------------------------
// Submissions, correspondence, decisions and tasks
// ---------------------------------------------------------------------------

export type SubmissionStatus =
  /** In the inbox, not yet prepared. */
  | 'received'
  | 'processing'
  /** Prepared, but open issues need the broker or a correction. */
  | 'needs_info'
  /** Broker request approved; waiting for the reply. */
  | 'awaiting_broker'
  | 'ready'
  | 'referred'
  | 'returned'
  | 'quoted'
  | 'declined'
  /** Preparation failed; evidence remains available for manual review. */
  | 'failed';

export interface BrokerInfo {
  company: string;
  contact: string;
  email: string;
}

export interface IssueCounts {
  missing: number;
  conflict: number;
  uncertain: number;
  attention: number;
  blocking: number;
  open: number;
}

export type DecisionType = 'quote' | 'decline' | 'refer' | 'request_information' | 'return_to_assistant';

/** One row in the inbox. */
export interface SubmissionSummary {
  id: string;
  insured: string;
  industry: string | null;
  headquarters: string | null;
  broker: BrokerInfo;
  subject: string;
  preview: string;
  receivedAt: string;
  /** Target for the first meaningful response. */
  dueAt: string;
  firstResponseAt: string | null;
  decidedAt: string | null;
  status: SubmissionStatus;
  coverageLines: string[];
  effectiveDate: string | null;
  tiv: number | null;
  locationCount: number | null;
  states: string[];
  assistantId: string | null;
  underwriterId: string | null;
  attachmentCount: number;
  issues: IssueCounts;
  issueCodes: string[];
  suggestion: SuggestedAction | null;
  requiredAuthority: Role | null;
  decision: DecisionType | null;
  overridden: boolean;
  duplicateIds: string[];
  /** "seed" rows are synthetic history; "live" rows were created in this workspace. */
  origin: 'seed' | 'live';
  /** True once a reviewer has changed a seeded row in this workspace. */
  touched: boolean;
  analysisVersion: number;
  guideVersion: string | null;
  /** Increments on every change; used for optimistic concurrency. */
  version: number;
  updatedAt: string;
  featured: string | null;
}

export type MessageStatus = 'received' | 'draft' | 'approved';

export interface Message {
  id: string;
  submissionId: string;
  direction: 'inbound' | 'outbound';
  status: MessageStatus;
  from: string;
  to: string;
  subject: string;
  body: string;
  at: string;
  documentIds: string[];
  /** Simulated messages never leave the application. */
  simulated: true;
  approvedBy?: string;
  approvedByName?: string;
  generatedBy?: LetterOrigin;
  model?: string | null;
  issueIds?: string[];
}

export interface EvidenceSnapshot {
  analysisVersion: number;
  guideVersion: string;
  guideHash: string;
  documents: Array<{ id: string; filename: string; sha256: string; docClass: DocClass | null }>;
  keyFacts: Array<{ label: string; display: string; source: string }>;
  openIssues: Array<{ id: string; title: string; kind: IssueKind; severity: IssueSeverity }>;
  triggeredRules: Array<{ id: string; title: string; effect: RuleEffect }>;
  recommendation: { action: SuggestedAction; summary: string } | null;
  /** SHA-256 over the snapshot content. */
  hash: string;
}

export interface Decision {
  id: string;
  submissionId: string;
  type: DecisionType;
  /** True for quote, decline and refer. */
  final: boolean;
  reason: string;
  /** Required when the decision differs from the suggestion. */
  overrideReason: string | null;
  disagreedWithSuggestion: boolean;
  suggestionAtDecision: SuggestedAction | null;
  acknowledgedIssueIds: string[];
  conditions: string[];
  ruleIdsCited: string[];
  decidedBy: string;
  decidedByName: string;
  decidedByRole: Role;
  authorityLimit: number | null;
  tivAtDecision: number | null;
  at: string;
  snapshot: EvidenceSnapshot;
}

export type TaskType = 'referral' | 'prepare' | 'broker_followup' | 'returned' | 'review';

export interface Task {
  id: string;
  type: TaskType;
  submissionId: string;
  title: string;
  detail: string;
  assigneeId: string | null;
  assigneeRole: Role;
  createdBy: string;
  createdAt: string;
  dueAt: string | null;
  status: 'open' | 'done';
  completedAt: string | null;
}

export interface Note {
  id: string;
  submissionId: string;
  by: string;
  byName: string;
  at: string;
  text: string;
}

/** Everything the workspace screen needs. */
export interface SubmissionDetail {
  summary: SubmissionSummary;
  messages: Message[];
  documents: DocumentRecord[];
  analysis: Analysis | null;
  analysisVersions: Array<{ version: number; createdAt: string; trigger: RunTrigger; triggerDetail: string; action: SuggestedAction | null; openIssues: number }>;
  latestRun: AgentRun | null;
  corrections: FactCorrection[];
  decisions: Decision[];
  tasks: Task[];
  notes: Note[];
  policySync: PolicySyncState;
  /** Set when the analysis no longer reflects the current guide or documents. */
  stale: { isStale: boolean; reason: string | null };
  /** True when a prepared simulated reply is available for this scenario. */
  replyAvailable: boolean;
  allowedDecisions: DecisionAvailability[];
}

export interface DecisionAvailability {
  type: DecisionType;
  allowed: boolean;
  /** Why the current persona cannot take this decision. */
  reason: string | null;
}

// ---------------------------------------------------------------------------
// Audit events
// ---------------------------------------------------------------------------

export type EventCategory = 'submission' | 'document' | 'agent' | 'evidence' | 'correspondence' | 'decision' | 'integration' | 'guide' | 'access';

export type EventType =
  | 'submission.received'
  | 'submission.assigned'
  | 'submission.status_changed'
  | 'submission.duplicate_flagged'
  | 'document.received'
  | 'document.classified'
  | 'document.rejected'
  | 'run.started'
  | 'run.step_completed'
  | 'run.completed'
  | 'run.requeued'
  | 'run.failed'
  | 'analysis.recorded'
  | 'fact.corrected'
  | 'issue.accepted'
  | 'broker.draft_generated'
  | 'broker.draft_edited'
  | 'broker.request_approved'
  | 'broker.reply_received'
  | 'decision.recorded'
  | 'decision.blocked'
  | 'decision.override'
  | 'task.created'
  | 'task.reassigned'
  | 'task.completed'
  | 'note.added'
  | 'policy.lookup'
  | 'policy.sync_requested'
  | 'policy.sync_succeeded'
  | 'policy.sync_failed'
  | 'guide.version_published'
  | 'export.generated'
  | 'question.answered'
  | 'persona.switched'
  | 'demo.changed'
  | 'workspace.created'
  | 'workspace.reset';

export interface AuditEvent {
  seq: number;
  id: string;
  at: string;
  category: EventCategory;
  type: EventType;
  submissionId: string | null;
  insured: string | null;
  actor: { kind: 'human' | 'agent' | 'system'; id: string; name: string; role: Role | null };
  summary: string;
  data: Record<string, unknown>;
  /** Hash chain: sha256(prevHash + canonical event). */
  prevHash: string;
  hash: string;
  origin: 'seed' | 'live';
}

export interface ChainVerification {
  ok: boolean;
  eventsChecked: number;
  headHash: string;
  brokenAtSeq: number | null;
  /** Decisions, corrections, analyses and guide versions stored in this workspace that were compared with their entry in the log. */
  recordsChecked: number;
  /** One sentence about the first record that is missing from the log or differs from it. */
  recordProblem: string | null;
  verifiedAt: string;
}

// ---------------------------------------------------------------------------
// Policy administration system (simulated)
// ---------------------------------------------------------------------------

export interface PolicyRecord {
  recordId: string;
  kind: 'client' | 'policy' | 'submission';
  insured: string;
  address: string;
  status: string;
  lines: string[];
  effectiveDate: string | null;
  expirationDate: string | null;
  premium: number | null;
  notes: string;
  source: 'existing' | 'tarnfield';
  submissionId: string | null;
  createdAt: string;
}

export interface PolicySyncAttempt {
  id: string;
  submissionId: string;
  insured: string;
  at: string;
  attempt: number;
  idempotencyKey: string;
  outcome: 'success' | 'failure' | 'duplicate';
  httpStatus: number;
  latencyMs: number;
  message: string;
  request: Record<string, unknown>;
  response: Record<string, unknown>;
}

export interface PolicySyncState {
  status: 'not_synced' | 'synced' | 'failed' | 'out_of_date';
  externalId: string | null;
  lastAttemptAt: string | null;
  attempts: number;
}

// ---------------------------------------------------------------------------
// Runtime status
// ---------------------------------------------------------------------------

export interface AiStatus {
  /** "limited" means the daily free allowance is used up and only cached inferences are served. */
  state: 'available' | 'limited' | 'outage_simulated';
  models: Array<{ id: string; label: string; task: string }>;
  budget: { workspaceUsed: number; workspaceLimit: number; globalUsed: number; globalLimit: number; resetsAt: string };
}

export interface Metrics {
  generatedAt: string;
  /** Figures over seeded synthetic history. */
  history: MetricBlock;
  /** Figures measured from what happened in this workspace. */
  live: LiveMetricBlock;
  byStatus: Array<{ status: SubmissionStatus; count: number }>;
  workload: Array<{ personId: string; name: string; role: Role; open: number; decided: number; tiv: number }>;
  assistantWorkload: Array<{ personId: string; name: string; open: number }>;
  missingItems: Array<{ code: string; label: string; count: number }>;
  aging: Array<{ bucket: string; count: number; submissionIds: string[] }>;
  bottlenecks: Array<{ stage: string; label: string; count: number; averageDays: number }>;
  referralReasons: Array<{ ruleId: string; title: string; count: number }>;
  weekly: Array<{ weekStart: string; received: number; decided: number }>;
  decisions: { quote: number; decline: number; refer: number; overridden: number; total: number };
}

export interface MetricBlock {
  submissions: number;
  open: number;
  overdue: number;
  dueSoon: number;
  averageFirstResponseDays: number | null;
  awaitingInformationPercent: number;
  pipelineTiv: number;
  overrideRate: number | null;
}

export interface LiveMetricBlock {
  runs: number;
  averagePreparationSeconds: number | null;
  medianPreparationSeconds: number | null;
  decisions: number;
  corrections: number;
  brokerRequests: number;
  neurons: number;
  modelCalls: number;
}
