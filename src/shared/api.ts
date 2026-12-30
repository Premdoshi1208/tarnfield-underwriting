/**
 * HTTP contract between the web client and the workspace.
 *
 * Every mutating request carries `x-tarnfield-client: web` (blocks cross-site
 * form posts) and `x-persona: <person id>`. Requests that must not run twice
 * also carry `idempotency-key`.
 */
import { z } from 'zod';
import type {
  AgentRun, AiStatus, Analysis, AuditEvent, ChainVerification, ChangeSet, Decision, DocumentRecord, GuideSearchHit, GuideVersion, Metrics,
  ParsedDocument, Person, PolicyRecord, PolicySyncAttempt, PolicySyncState, SourceRef, SubmissionDetail, SubmissionSummary, Task,
} from './domain';
import type { SamplePackage } from './seed';

export const LIMITS = {
  maxFileBytes: 5 * 1024 * 1024,
  /** At a time. What a submission may hold in the end is limited separately. */
  maxFilesPerSubmission: 10,
  maxTotalUploadBytes: 20 * 1024 * 1024,
  maxDocumentsOnFile: 25,
  maxBytesOnFile: 40 * 1024 * 1024,
  maxWorkspaceBytes: 100 * 1024 * 1024,
  maxPdfPages: 30,
  maxSheetCells: 20_000,
  maxEmailBody: 20_000,
  maxLiveSubmissions: 40,
  acceptedExtensions: ['pdf', 'xlsx', 'csv', 'txt'] as const,
};

const text = (max: number) => z.string().trim().max(max);
const id = z.string().min(1).max(120).regex(/^[A-Za-z0-9_:.@-]+$/);

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

export const PersonaRequest = z.object({ personaId: id });

export const EmailInput = z.object({
  fromName: text(120).min(1, 'Enter the sender name.'),
  fromEmail: z.email('Enter a valid sender address.').max(200),
  company: text(160).min(1, 'Enter the broker company.'),
  subject: text(300).min(1, 'Enter a subject.'),
  body: text(LIMITS.maxEmailBody).min(1, 'Paste the email body.'),
});
export type EmailInput = z.infer<typeof EmailInput>;

/** POST /api/submissions is multipart: a JSON `email` part, `files` parts, and an optional JSON `ocr` part keyed by filename. */

export const GenerateRequest = z.object({
  template: z.enum(['random', 'complete', 'missing_losses', 'value_mismatch', 'senior_authority', 'outside_appetite', 'open_claim']).default('random'),
  /** Start preparation as soon as the submission arrives. */
  analyze: z.boolean().default(true),
});
export type GenerateRequest = z.infer<typeof GenerateRequest>;

export const SampleRequest = z.object({ sampleId: id, analyze: z.boolean().default(true) });

export const AnalyzeRequest = z.object({ mode: z.enum(['live', 'auto']).default('live') });

export const CorrectFactRequest = z.object({
  /** Raw text as typed; the server parses it according to the fact's type. */
  value: text(2000).min(1, 'Enter the corrected value.'),
  reason: text(1000).min(8, 'Explain the correction in at least 8 characters.'),
  analysisVersion: z.number().int().positive(),
});
export type CorrectFactRequest = z.infer<typeof CorrectFactRequest>;

export const AcceptIssueRequest = z.object({
  note: text(1000).min(8, 'Explain why this is acceptable in at least 8 characters.'),
  analysisVersion: z.number().int().positive(),
});

export const AssignRequest = z.object({
  assistantId: id.nullable().optional(),
  underwriterId: id.nullable().optional(),
});

export const BulkRequest = z.object({
  ids: z.array(id).min(1).max(60),
  action: z.discriminatedUnion('type', [
    z.object({ type: z.literal('assign'), assistantId: id.nullable().optional(), underwriterId: id.nullable().optional() }),
    z.object({ type: z.literal('analyze') }),
  ]),
});
export type BulkRequest = z.infer<typeof BulkRequest>;

export const NoteRequest = z.object({ text: text(2000).min(1, 'Write a note first.') });

export const BrokerDraftRequest = z.object({
  subject: text(300).min(1, 'Enter a subject.'),
  body: text(10_000).min(1, 'The message is empty.'),
  /** Version of the analysis whose open items the letter asks about. 0 when there is none. */
  analysisVersion: z.number().int().nonnegative(),
  /** `at` of the saved draft the person started from, or null when it was the generated one. Two people cannot overwrite each other this way. */
  draftSavedAt: z.string().max(40).nullable(),
});
export type BrokerDraftRequest = z.infer<typeof BrokerDraftRequest>;

/** POST /api/submissions/:id/broker-reply is multipart: JSON `reply` part and optional `files` / `ocr` parts. */
export const BrokerReplyInput = z.object({
  body: text(LIMITS.maxEmailBody).min(1, 'Write the reply first.'),
  /** Attach the documents prepared for this scenario. */
  includePrepared: z.boolean().default(true),
});

/** The server checks the length of the reason and the confirmation with the other rules for a decision, so that an attempt without them is on record too. */
export const DecisionRequest = z.object({
  type: z.enum(['quote', 'decline', 'refer', 'request_information', 'return_to_assistant']),
  reason: text(3000).default(''),
  overrideReason: text(3000).optional(),
  conditions: z.array(text(300).min(1)).max(10).default([]),
  acknowledgedIssueIds: z.array(z.string().max(200)).max(60).default([]),
  /** Version of the analysis the person was looking at. */
  analysisVersion: z.number().int().positive(),
  /** Version of the submission row, for optimistic concurrency. */
  submissionVersion: z.number().int().nonnegative(),
  /** Set by the confirmation step. */
  confirmed: z.boolean().default(false),
});
export type DecisionRequest = z.infer<typeof DecisionRequest>;

export const PublishGuideRequest = z.object({
  baseVersion: text(20),
  changeNote: text(600).min(8, 'Describe what changed.'),
  edits: z.array(z.object({
    ruleId: id,
    text: text(2000).min(20).optional(),
    params: z.record(z.string(), z.union([z.number(), z.string(), z.array(z.string())])).optional(),
  })).min(1, 'Change at least one rule.').max(40),
});
export type PublishGuideRequest = z.infer<typeof PublishGuideRequest>;

export const GuideSearchRequest = z.object({ query: text(300).min(3) });

export const PolicySyncRequest = z.object({ submissionVersion: z.number().int().nonnegative(), confirmed: z.literal(true) });

export const DemoControlsRequest = z.object({
  aiOutage: z.boolean().optional(),
  policyOutage: z.enum(['none', 'next_request', 'all']).optional(),
});

export const AskRequest = z.object({ question: text(500).min(3, 'Ask a question first.') });

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

export interface ApiErrorBody {
  error: {
    code:
      | 'invalid_request' | 'not_found' | 'forbidden' | 'conflict' | 'stale_analysis' | 'invalid_transition' | 'override_required'
      | 'authority_exceeded' | 'unsupported_file' | 'rate_limited' | 'budget_exhausted' | 'ai_unavailable' | 'policy_system_unavailable' | 'internal';
    message: string;
    fields?: Record<string, string>;
  };
}

export interface BootstrapResponse {
  workspace: { id: string; createdAt: string; expiresAfterDays: number };
  persona: Person;
  personas: Person[];
  people: Person[];
  guideVersion: string;
  ai: AiStatus;
  demo: DemoState;
  counts: Record<string, number>;
  walkthrough: { submissionId: string; steps: WalkthroughStep[] };
}

export interface DemoState {
  aiOutage: boolean;
  policyOutage: 'none' | 'next_request' | 'all';
}

export interface WalkthroughStep {
  id: string;
  title: string;
  detail: string;
  done: boolean;
  /** In-app link for the step. */
  href: string;
  personaId: string | null;
}

export interface SubmissionsResponse { submissions: SubmissionSummary[]; now: string }
export interface CreateSubmissionResponse { submission: SubmissionSummary; rejectedFiles: Array<{ filename: string; reason: string }> }
export type SubmissionResponse = SubmissionDetail;
export interface AnalysisResponse { analysis: Analysis; run: AgentRun | null }
export interface DocumentResponse { document: DocumentRecord; parsed: ParsedDocument }
export type ChangesResponse = ChangeSet;
export interface RunResponse { run: AgentRun | null }
export interface DecisionResponse { decision: Decision; detail: SubmissionDetail; replayed: boolean }
/** A decision as a list shows it: who decided what, and what the agents had suggested at that moment. The evidence stays with the submission. */
export type DecisionRow = Omit<Decision, 'snapshot' | 'conditions' | 'acknowledgedIssueIds' | 'ruleIdsCited'> & { insured: string; analysisVersion: number; guideVersion: string };
export interface DecisionsResponse { decisions: DecisionRow[] }
export interface BrokerReplyPreview { available: boolean; from: string; subject: string; body: string; files: Array<{ filename: string; bytes: number; url: string }> }
export interface TasksResponse { tasks: Array<Task & { submission: SubmissionSummary | null }> }
export interface AuditEventsResponse { events: AuditEvent[]; total: number; chain: { headHash: string; length: number } }
export type AuditVerifyResponse = ChainVerification;
export interface GuideResponse { current: GuideVersion; versions: Array<Omit<GuideVersion, 'rules'> & { ruleCount: number; decisions: number }> }
export interface GuideVersionResponse { version: GuideVersion }
export interface GuideSearchResponse { hits: GuideSearchHit[]; mode: 'semantic' | 'keyword'; model: string | null; latencyMs: number }
export type MetricsResponse = Metrics;
export interface PolicyStatusResponse {
  connection: { status: 'connected' | 'degraded' | 'offline'; endpoint: string; lastCheckedAt: string; averageLatencyMs: number | null };
  records: PolicyRecord[];
  attempts: PolicySyncAttempt[];
  demo: DemoState;
}
export interface PolicyPreviewResponse { payload: Record<string, unknown>; matches: PolicyRecord[]; state: PolicySyncState; idempotencyKey: string }
export interface PolicySyncResponse { attempt: PolicySyncAttempt; state: PolicySyncState; detail: SubmissionDetail }
export interface SamplesResponse { samples: SamplePackage[] }
export interface AskResponse {
  answered: boolean;
  statements: Array<{ text: string; cites: string[] }>;
  sources: Array<{ id: string; label: string; ref: SourceRef | null; ruleId?: string }>;
  toolCalls: Array<{ tool: string; input: string; output: string }>;
  model: string;
  mode: 'live' | 'cached';
}

/** Messages pushed over the /api/live WebSocket. */
export type LiveMessage =
  | { type: 'hello'; workspaceId: string }
  | { type: 'run'; run: AgentRun }
  | { type: 'submission'; id: string; version: number; status: SubmissionSummary['status'] }
  | { type: 'reset' };

/**
 * Routes
 *
 * GET    /api/bootstrap                                   BootstrapResponse (creates the workspace cookie on first visit)
 * POST   /api/persona                                     PersonaRequest -> BootstrapResponse
 * POST   /api/workspace/reset                             -> BootstrapResponse
 * POST   /api/demo                                        DemoControlsRequest -> BootstrapResponse
 * GET    /api/live                                        WebSocket, LiveMessage
 *
 * GET    /api/submissions                                 SubmissionsResponse
 * POST   /api/submissions?analyze=1                       multipart -> CreateSubmissionResponse
 * POST   /api/submissions/generate                        GenerateRequest -> CreateSubmissionResponse
 * POST   /api/submissions/sample                          SampleRequest -> CreateSubmissionResponse
 * POST   /api/submissions/bulk                            BulkRequest -> SubmissionsResponse
 * GET    /api/submissions/:id                             SubmissionResponse
 * POST   /api/submissions/:id/analyze                     AnalyzeRequest -> RunResponse (202)
 * GET    /api/submissions/:id/run                         RunResponse (latest run, for polling when the socket is down)
 * GET    /api/submissions/:id/analysis/:version           AnalysisResponse
 * GET    /api/submissions/:id/changes?from=&to=           ChangesResponse
 * POST   /api/submissions/:id/documents                   multipart files/ocr -> SubmissionResponse, then reanalysis
 * POST   /api/submissions/:id/facts/:factId/correct       CorrectFactRequest -> SubmissionResponse, then reanalysis
 * POST   /api/submissions/:id/issues/:issueId/accept      AcceptIssueRequest -> SubmissionResponse
 * POST   /api/submissions/:id/assign                      AssignRequest -> SubmissionResponse
 * POST   /api/submissions/:id/notes                       NoteRequest -> SubmissionResponse
 * PUT    /api/submissions/:id/broker-draft                BrokerDraftRequest -> SubmissionResponse
 * POST   /api/submissions/:id/broker-draft/approve        BrokerDraftRequest -> SubmissionResponse
 * GET    /api/submissions/:id/broker-reply                BrokerReplyPreview
 * POST   /api/submissions/:id/broker-reply                multipart -> SubmissionResponse, then reanalysis
 * POST   /api/submissions/:id/decision                    DecisionRequest + idempotency-key -> DecisionResponse
 * GET    /api/submissions/:id/policy                      PolicyPreviewResponse
 * POST   /api/submissions/:id/policy/sync                 PolicySyncRequest + idempotency-key -> PolicySyncResponse
 * POST   /api/submissions/:id/ask                         AskRequest -> AskResponse
 * GET    /api/submissions/:id/events                      AuditEventsResponse
 * GET    /api/submissions/:id/report.pdf                  decision report
 * GET    /api/submissions/:id/audit.json                  audit package
 *
 * GET    /api/documents/:id                               DocumentResponse
 * GET    /api/documents/:id/file                          original bytes
 *
 * GET    /api/tasks                                       TasksResponse
 * GET    /api/audit/events?q=&category=&actor=&submission=&from=&to=&limit=&offset=   AuditEventsResponse
 * GET    /api/audit/verify                                AuditVerifyResponse
 * GET    /api/decisions                                   DecisionsResponse, newest first
 * GET    /api/audit/events.csv, /api/submissions.csv, /api/decisions.csv
 *
 * GET    /api/guide                                       GuideResponse
 * GET    /api/guide/versions/:version                     GuideVersionResponse
 * POST   /api/guide/versions                              PublishGuideRequest -> GuideResponse
 * POST   /api/guide/search                                GuideSearchRequest -> GuideSearchResponse
 *
 * GET    /api/metrics                                     MetricsResponse
 * GET    /api/policy                                      PolicyStatusResponse
 * GET    /api/policy/lookup?q=                            { records: PolicyRecord[] }
 * POST   /api/policy/retry/:submissionId                  -> PolicySyncResponse
 * GET    /api/samples                                     SamplesResponse
 */
export const API_NOTES = 'See the comment above for the full route list.';
