/** The audit package: one submission with all its evidence, as one JSON document. */
import type {
  AgentRun, Analysis, AuditEvent, ChainVerification, Decision, DocumentRecord, FactCorrection, GuideVersion, Message, Note, Person, PolicySyncAttempt,
  PolicySyncState, SubmissionDetail, SubmissionSummary, Task,
} from '../../shared/domain';
import { hashOf } from '../workspace/canonical';

/** Raise the major version when a field is removed or changes its meaning, and the minor version when one is added. */
export const AUDIT_PACKAGE_SCHEMA = { name: 'tarnfield.audit-package', version: '1.0.0' } as const;

export interface AuditPackageInput {
  workspaceId: string;
  detail: SubmissionDetail;
  /** Every version, not only the latest. */
  analyses: Analysis[];
  runs: AgentRun[];
  /** Audit events. Those of other submissions are left out of the package. */
  events: AuditEvent[];
  chain: ChainVerification;
  /** Guide versions that are available. Those that were not used are left out. */
  guides: GuideVersion[];
  policyAttempts?: PolicySyncAttempt[];
  generatedAt: string;
  generatedBy: Person;
}

export interface AuditPackage {
  schema: typeof AUDIT_PACKAGE_SCHEMA;
  export: {
    application: string;
    workspaceId: string;
    submissionId: string;
    generatedAt: string;
    generatedBy: Pick<Person, 'id' | 'name' | 'role' | 'title'>;
    counts: Record<'documents' | 'analyses' | 'runs' | 'corrections' | 'messages' | 'decisions' | 'events' | 'guides' | 'policyAttempts', number>;
    limitations: string[];
    verification: string[];
  };
  submission: SubmissionSummary;
  /** `url` is left out because it only works inside the application. */
  documents: Array<Omit<DocumentRecord, 'url'>>;
  analyses: Analysis[];
  runs: Array<AgentRun & { models: string[] }>;
  corrections: FactCorrection[];
  correspondence: Message[];
  decisions: Decision[];
  tasks: Task[];
  notes: Note[];
  policySystem: { state: PolicySyncState; attempts: PolicySyncAttempt[] };
  events: AuditEvent[];
  chainVerification: ChainVerification;
  /** Full text of every guide version that an analysis or a decision used. */
  guides: GuideVersion[];
  /** Versions that were used but could not be included. */
  guidesNotIncluded: string[];
  /** SHA-256 of everything above. */
  packageHash: string;
}

const LIMITATIONS = [
  'All data is synthetic. The companies, brokers, people, documents and amounts do not exist.',
  'People are simulated identities. The demonstration has no sign-in, so this file cannot prove who took an action.',
  'The activity log is tamper-evident inside the application. This file is not a certified record or an electronic signature.',
  'Original documents are not embedded. Compare a file with the SHA-256 fingerprint in its document record.',
];

const VERIFICATION = [
  'Canonical JSON means RFC 8785: keys sorted, no whitespace. Hashes are SHA-256 in lower-case hexadecimal.',
  'packageHash is the hash of this object as canonical JSON, without packageHash itself.',
  'An event hash is the hash of prevHash, one line feed, and the event as canonical JSON without prevHash and hash.',
  'Entry numbers have gaps because events of other submissions are left out. chainVerification covers the whole workspace log.',
  'The contentHash of a guide is the hash of its rules as canonical JSON.',
];

export function buildAuditPackage(input: AuditPackageInput): AuditPackage {
  const { detail, workspaceId, generatedAt, generatedBy } = input;
  const analyses = [...input.analyses].sort((a, b) => a.version - b.version);
  const runs = [...input.runs].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const events = input.events.filter((event) => event.submissionId === detail.summary.id).sort((a, b) => a.seq - b.seq);
  const policyAttempts = input.policyAttempts ?? [];
  const guidesUsed = new Set([...analyses.map((analysis) => analysis.guideVersion), ...detail.decisions.map((decision) => decision.snapshot.guideVersion)]);
  const guides = input.guides.filter((guide) => guidesUsed.has(guide.version));

  const content: Omit<AuditPackage, 'packageHash'> = {
    schema: AUDIT_PACKAGE_SCHEMA,
    export: {
      application: 'Tarnfield Underwriting Intelligence',
      workspaceId,
      submissionId: detail.summary.id,
      generatedAt,
      generatedBy: { id: generatedBy.id, name: generatedBy.name, role: generatedBy.role, title: generatedBy.title },
      counts: {
        documents: detail.documents.length, analyses: analyses.length, runs: runs.length, corrections: detail.corrections.length, messages: detail.messages.length,
        decisions: detail.decisions.length, events: events.length, guides: guides.length, policyAttempts: policyAttempts.length,
      },
      limitations: LIMITATIONS,
      verification: VERIFICATION,
    },
    submission: detail.summary,
    documents: detail.documents.map(({ url: _url, ...document }) => document),
    analyses,
    runs: runs.map((run) => ({ ...run, models: modelsUsed(run) })),
    corrections: detail.corrections,
    correspondence: detail.messages,
    decisions: detail.decisions,
    tasks: detail.tasks,
    notes: detail.notes,
    policySystem: { state: detail.policySync, attempts: policyAttempts },
    events,
    chainVerification: input.chain,
    guides,
    guidesNotIncluded: [...guidesUsed].filter((version) => !guides.some((guide) => guide.version === version)),
  };
  return { ...content, packageHash: hashOf(content) };
}

const modelsUsed = (run: AgentRun): string[] => [...new Set(run.steps.flatMap((step) => step.modelCalls.map((call) => call.model)))].sort();
