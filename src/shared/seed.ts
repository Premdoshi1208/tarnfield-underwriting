import type {
  AgentRun, Analysis, AuditEvent, Decision, DocumentRecord, FactCorrection, Message, Note, ParsedDocument, PolicyRecord, PolicySyncAttempt, SubmissionSummary, Task,
} from './domain';
import type { Scenario } from '../synthetic/types';

/** Written to public/seed/index.json by scripts/build-seed.ts. Read-only at runtime. */
export interface SeedIndex {
  schema: 1;
  generatedAt: string;
  /** The "now" that every seeded timestamp is relative to. Workspaces shift them to their own creation time. */
  anchor: string;
  summaries: SubmissionSummary[];
  policyRecords: PolicyRecord[];
  /** Number of seeded audit events, by submission id. */
  eventCounts: Record<string, number>;
  /** Weekly volumes before Tarnfield, generated from the client's stated averages. */
  baselineWeekly: Array<{ weekStart: string; received: number; decided: number; averageFirstResponseDays: number }>;
  models: Record<string, string>;
}

export type SeedEvent = Omit<AuditEvent, 'seq' | 'prevHash' | 'hash' | 'origin'>;

export interface SeedReply {
  from: string;
  subject: string;
  body: string;
  files: Array<{ filename: string; mime: string; bytes: number; sha256: string; url: string; ocrUrl?: string }>;
}

/** Written to public/seed/cases/<submission id>.json. */
export interface SeedCase {
  summary: SubmissionSummary;
  messages: Message[];
  documents: DocumentRecord[];
  parsed: Record<string, ParsedDocument>;
  analyses: Analysis[];
  runs: AgentRun[];
  corrections: FactCorrection[];
  decisions: Decision[];
  tasks: Task[];
  notes: Note[];
  /** What was sent to the policy system, oldest first. */
  policyAttempts?: PolicySyncAttempt[];
  events: SeedEvent[];
  reply: SeedReply | null;
}

/** Downloadable packages listed in the "Receive new submission" dialog. */
export interface SamplePackage {
  id: string;
  title: string;
  description: string;
  insured: string;
  broker: string;
  email: { from: string; fromName: string; company: string; subject: string; body: string };
  files: Array<{ filename: string; mime: string; bytes: number; url: string; ocrUrl?: string }>;
  zipUrl: string;
  scenario?: Scenario;
}
