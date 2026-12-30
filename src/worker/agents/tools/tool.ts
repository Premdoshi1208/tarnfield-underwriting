/** What a tool is, and what each one takes and gives back. */
import type {
  AgentId, DuplicateCandidate, ExposureTotals, GuideRule, GuideVersion, Issue, LossStats, PolicyMatch, ToolName,
} from '../../../shared/domain';
import type { JsonSchema } from '../../ai';
import type { ExtractedTable, GuideSearch, PipelineDeps, SearchHit } from '../../contracts';
import type { CaseDocument } from '../case/case-documents';
import type { CaseState } from '../case/case-state';
import type { EvidenceItem } from '../case/evidence';

/** The seven agents, and the box in which people ask about a file. */
export type ToolUser = AgentId | 'questions';

/** What tools can see. */
export interface ToolEnvironment {
  documents: CaseDocument[];
  guide: GuideVersion;
  searchGuide(query: string): Promise<GuideSearch>;
  /** The case while it is being prepared. Null once the analysis is finished. */
  state: CaseState | null;
  /** Everything that can be cited at the moment. */
  evidence(): EvidenceItem[];
  /** Registers outside the submission. The question box has none. */
  registers: Pick<PipelineDeps, 'findSimilar' | 'lookupPolicy'> | null;
}

export type Nothing = Record<string, never>;

export interface DocumentPart {
  document: CaseDocument;
  text: string;
  /** Where to go on reading. Null at the end of the document. */
  nextLine: number | null;
}

export interface Passage {
  document: CaseDocument;
  hit: SearchHit;
}

export interface GuideHit {
  rule: GuideRule;
  score: number;
}

export interface AuthorityLimits {
  /** Largest total insured value each role may decide on. */
  limits: Array<{ role: string; limit: number }>;
  /** Rules that hand a file to a senior underwriter. */
  referring: GuideRule[];
}

export interface BrokerMessage {
  /** First name of the person at the brokerage. */
  contact: string;
  subject: string;
  intro: string;
  items: string[];
  closing: string;
}

export interface CitationCheck {
  citation: string;
  isKnown: boolean;
  sources: number;
  /** Sources whose quote is no longer at the cited place. */
  broken: number;
}

export interface ToolTypes {
  read_document: { input: { document: string; from_line?: number }; output: DocumentPart };
  search_document: { input: { query: string; document?: string }; output: Passage[] };
  extract_spreadsheet_rows: { input: { document: string }; output: ExtractedTable[] };
  search_appetite_guide: { input: { query: string }; output: GuideHit[] };
  calculate_total_insured_value: { input: Nothing; output: ExposureTotals };
  calculate_loss_statistics: { input: Nothing; output: LossStats };
  check_required_documents: { input: Nothing; output: Issue[] };
  compare_cross_document_facts: { input: Nothing; output: Issue[] };
  /** Null when the policy system does not answer. */
  lookup_existing_policy: { input: { insured: string; address?: string }; output: PolicyMatch[] | null };
  find_similar_submissions: { input: { insured: string; addresses?: string[]; effective_date?: string }; output: DuplicateCandidate[] };
  retrieve_authority_limits: { input: Nothing; output: AuthorityLimits };
  draft_broker_response: { input: BrokerMessage; output: { subject: string; body: string } };
  validate_evidence: { input: { citations: string[] }; output: CitationCheck[] };
}

export interface Tool<Input, Output> {
  /** Tells the model what the tool is for. */
  description: string;
  /** There is no third kind. Nothing here can decide, send or change a record. */
  effect: 'read' | 'draft';
  allowedFor: readonly ToolUser[];
  input: JsonSchema;
  run(input: Input, environment: ToolEnvironment): Output | Promise<Output>;
  /** The result as a model reads it. */
  answer(output: Output): string;
  /** Input and result in a few words, for the record of the run. */
  describe(input: Input): string;
  summarize(output: Output): string;
}

export type ToolRegistry = { [Name in ToolName]: Tool<ToolTypes[Name]['input'], ToolTypes[Name]['output']> };

/** The request makes no sense, for example because it names a document that does not exist. The model is told and can try again. */
export class ToolInputError extends Error {
  override name = 'ToolInputError';
}

export const NO_INPUT: JsonSchema = { type: 'object', properties: {}, additionalProperties: false };
