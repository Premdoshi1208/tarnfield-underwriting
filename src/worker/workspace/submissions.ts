/**
 * Submissions, stored copy-on-write over the read-only seed.
 *
 * Reading merges the seed case with whatever this workspace added or changed.
 * The first change to a seeded submission writes its row; until then it costs
 * nothing. All changes go through `edit`, which gives them one transaction, one
 * version increment and their audit events.
 */
import type {
  AgentRun, Analysis, Decision, DocumentRecord, FactCorrection, IssueResolution, Message, Note, ParsedDocument, PolicySyncAttempt, SubmissionStatus,
  SubmissionSummary, Task,
} from '../../shared/domain';
import type { SeedCase } from '../../shared/seed';
import { canTransition, isDecided, STATUS_LABEL } from '../../shared/workflow';
import type { Scenario } from '../../synthetic/types';
import type { OtherSubmission } from '../analysis';
import { ApiError } from './errors';
import type { Actor, EventDraft, EventLog } from './events';
import { analysisRecord, correctionRecord, decisionRecord, type StoredRecord } from './fingerprints';
import type { SeedHistory } from './seeds';
import type { SqlStore, SqlValue } from './sql';

/** Shown until preparation has read the insured name from a document. */
export const UNIDENTIFIED_INSURED = 'Not yet identified';

/** What to call the insured in the audit trail. */
const insuredName = (summary: SubmissionSummary): string | null => (summary.insured === UNIDENTIFIED_INSURED ? null : summary.insured);

/** Records that can change or are too small for a table of their own, by kind. */
export interface RecordKinds {
  message: Message;
  document: DocumentRecord;
  task: Task;
  note: Note;
  /** Keyed by issue id. */
  acceptance: IssueResolution;
  /** Attempts to send the submission to the policy system. */
  policy_attempt: PolicySyncAttempt;
  /** One per submission: what duplicate detection compares. */
  profile: OtherSubmission;
  /** One per generated submission: the scenario its broker reply is built from. */
  scenario: Scenario;
}

/** The prepared reply is delivered at most once, so its message has a fixed id. */
export const preparedReplyId = (submissionId: string): string => `msg-${submissionId}-prepared-reply`;

const oldestFirst = <T>(pick: (item: T) => string) => (a: T, b: T) => pick(a).localeCompare(pick(b));

/** An email comes before the files attached to it. */
const byArrival = (a: DocumentRecord, b: DocumentRecord) =>
  a.receivedAt.localeCompare(b.receivedAt) || Number(b.kind === 'email') - Number(a.kind === 'email') || a.filename.localeCompare(b.filename);

/** A read-only view of one submission. Loads each kind of record when it is first asked for. */
export class SubmissionFile {
  private readonly loaded = new Map<string, unknown>();

  constructor(protected readonly sql: SqlStore, readonly seed: SeedCase | null, protected current: SubmissionSummary) {}

  get summary(): SubmissionSummary {
    return this.current;
  }

  messages(): Message[] {
    return this.load('messages', () => this.merge('message', this.seed?.messages).sort(oldestFirst((m) => m.at)));
  }

  documents(): DocumentRecord[] {
    return this.load('documents', () => this.merge('document', this.seed?.documents).sort(byArrival));
  }

  tasks(): Task[] {
    return this.load('tasks', () => this.merge('task', this.seed?.tasks).sort(oldestFirst((t) => t.createdAt)));
  }

  notes(): Note[] {
    return this.load('notes', () => this.merge('note', this.seed?.notes).sort(oldestFirst((n) => n.at)));
  }

  policyAttempts(): PolicySyncAttempt[] {
    return this.load('policyAttempts', () => this.merge('policy_attempt', this.seed?.policyAttempts).sort(oldestFirst((a) => a.at)));
  }

  corrections(): FactCorrection[] {
    return this.load('corrections', () => {
      const rows = this.sql.query<{ body: string }>('SELECT body FROM corrections WHERE submission_id = ?', this.current.id);
      return [...(this.seed?.corrections ?? []), ...rows.map((row) => JSON.parse(row.body) as FactCorrection)].sort(oldestFirst((c) => c.at));
    });
  }

  decisions(): Decision[] {
    return this.load('decisions', () => {
      const rows = this.sql.query<{ body: string }>('SELECT body FROM decisions WHERE submission_id = ?', this.current.id);
      return [...(this.seed?.decisions ?? []), ...rows.map((row) => JSON.parse(row.body) as Decision)].sort(oldestFirst((d) => d.at));
    });
  }

  /** Every version, oldest first. */
  analyses(): Analysis[] {
    return this.load('analyses', () => {
      const rows = this.sql.query<{ body: string }>('SELECT body FROM analyses WHERE submission_id = ? ORDER BY version', this.current.id);
      return [...(this.seed?.analyses ?? []), ...rows.map((row) => JSON.parse(row.body) as Analysis)];
    });
  }

  latestAnalysis(): Analysis | null {
    return this.analyses().at(-1) ?? null;
  }

  runs(): AgentRun[] {
    return this.load('runs', () => {
      const rows = this.sql.query<{ body: string }>('SELECT body FROM runs WHERE submission_id = ? ORDER BY queued_at', this.current.id);
      return [...(this.seed?.runs ?? []), ...rows.map((row) => JSON.parse(row.body) as AgentRun)];
    });
  }

  /** Issues a person has accepted, by issue id, including any accepted in the seeded history. */
  acceptances(): Record<string, IssueResolution> {
    return this.load('acceptances', () => {
      const seeded = (this.seed?.analyses.at(-1)?.issues ?? []).flatMap((issue) => (issue.resolution?.how === 'accepted' ? [[issue.id, issue.resolution] as const] : []));
      return { ...Object.fromEntries(seeded), ...Object.fromEntries(this.rows('acceptance').map(({ id, value }) => [id, value])) };
    });
  }

  scenario(): Scenario | null {
    return this.load('scenario', () => this.rows('scenario')[0]?.value ?? null);
  }

  /** True while a reply written for this scenario is waiting to be delivered. */
  hasPreparedReply(): boolean {
    const isPrepared = Boolean(this.seed?.reply ?? this.scenario()?.reply);
    return isPrepared && !this.messages().some((message) => message.id === preparedReplyId(this.current.id));
  }

  parsedDocument(documentId: string): ParsedDocument | null {
    const seeded = this.seed?.parsed[documentId];
    if (seeded) return seeded;
    const [row] = this.sql.query<{ body: string }>('SELECT body FROM document_texts WHERE document_id = ?', documentId);
    return row ? (JSON.parse(row.body) as ParsedDocument) : null;
  }

  /** The original bytes of a document received here. Null for emails and for files that ship with the app. */
  originalFile(documentId: string): Uint8Array | null {
    const [row] = this.sql.query<{ bytes: Uint8Array }>('SELECT bytes FROM document_files WHERE document_id = ?', documentId);
    return row?.bytes ?? null;
  }

  protected forget(): void {
    this.loaded.clear();
  }

  protected rows<K extends keyof RecordKinds>(kind: K): Array<{ id: string; value: RecordKinds[K] }> {
    return this.sql
      .query<{ id: string; body: string }>('SELECT id, body FROM records WHERE submission_id = ? AND kind = ?', this.current.id, kind)
      .map((row) => ({ id: row.id, value: JSON.parse(row.body) as RecordKinds[K] }));
  }

  /** Seeded records first, each replaced by the workspace's own copy when there is one. */
  private merge<K extends 'message' | 'document' | 'task' | 'note' | 'policy_attempt'>(kind: K, seeded: Array<RecordKinds[K]> | undefined): Array<RecordKinds[K]> {
    const merged = new Map((seeded ?? []).map((item) => [item.id, item]));
    for (const { id, value } of this.rows(kind)) merged.set(id, value);
    return [...merged.values()];
  }

  private load<T>(key: string, read: () => T): T {
    if (!this.loaded.has(key)) this.loaded.set(key, read());
    return this.loaded.get(key) as T;
  }
}

/** Collects the changes to one submission. Exists only inside `SubmissionStore.edit` and `create`. */
export class SubmissionEditor extends SubmissionFile {
  private changed: boolean;
  private readonly events: EventDraft[] = [];
  private readonly afterCommit: Array<() => void> = [];

  constructor(sql: SqlStore, seed: SeedCase | null, summary: SubmissionSummary, readonly actor: Actor, readonly at: string, private readonly isNew = false) {
    super(sql, seed, summary);
    this.changed = isNew;
  }

  update(patch: Partial<SubmissionSummary>): void {
    this.current = { ...this.current, ...patch };
    this.changed = true;
  }

  /**
   * Changes the status, or explains why the workflow does not allow it. A path
   * of several statuses must be valid at every step and is recorded as one change.
   */
  moveTo(...path: SubmissionStatus[]): void {
    const from = this.current.status;
    for (const status of path) {
      if (!canTransition(this.current.status, status)) throw transitionError(this.current, status);
      if (this.current.status !== status) this.update({ status });
    }
    const to = this.current.status;
    if (from === to) return;
    this.record({ type: 'submission.status_changed', summary: `Status changed from ${STATUS_LABEL[from].toLowerCase()} to ${STATUS_LABEL[to].toLowerCase()}.`, data: { from, to } });
  }

  put<K extends keyof RecordKinds>(kind: K, id: string, value: RecordKinds[K]): void {
    this.write(
      'INSERT INTO records (submission_id, kind, id, body) VALUES (?, ?, ?, ?) ON CONFLICT (submission_id, kind, id) DO UPDATE SET body = excluded.body',
      this.current.id, kind, id, JSON.stringify(value),
    );
  }

  /** Stores a document received here. Originals that ship with the app are not copied: their `url` points to the static file. */
  addDocument(record: DocumentRecord, parsed: ParsedDocument, original: Uint8Array | null): void {
    this.put('document', record.id, record);
    this.write('INSERT INTO document_texts (document_id, body) VALUES (?, ?)', record.id, JSON.stringify(parsed));
    if (original) this.write('INSERT INTO document_files (document_id, bytes) VALUES (?, ?)', record.id, original);
  }

  addCorrection(correction: FactCorrection): void {
    this.write('INSERT INTO corrections (submission_id, id, body) VALUES (?, ?, ?)', this.current.id, correction.id, JSON.stringify(correction));
  }

  addAnalysis(analysis: Analysis): void {
    this.write('INSERT INTO analyses (submission_id, version, body) VALUES (?, ?, ?)', this.current.id, analysis.version, JSON.stringify(analysis));
  }

  /** Adds a run or replaces its last saved state. `attempts` counts how often it was started. */
  saveRun(run: AgentRun, attempts: number): void {
    this.write(
      `INSERT INTO runs (id, submission_id, status, attempts, queued_at, body) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET status = excluded.status, attempts = excluded.attempts, body = excluded.body`,
      run.id, this.current.id, run.status, attempts, this.at, JSON.stringify(run),
    );
  }

  addDecision(decision: Decision, idempotencyKey: string, requestHash: string): void {
    this.write(
      'INSERT INTO decisions (id, submission_id, idempotency_key, request_hash, body) VALUES (?, ?, ?, ?, ?)',
      decision.id, this.current.id, idempotencyKey, requestHash, JSON.stringify(decision),
    );
  }

  /** Adds an audit event about this submission. On its own it does not count as a change to the submission. */
  record(event: Omit<EventDraft, 'actor' | 'submissionId' | 'insured'> & { actor?: Actor }): void {
    this.events.push({ actor: this.actor, ...event, submissionId: this.current.id });
  }

  /** Runs once the transaction has committed, and never when it did not. */
  onCommit(action: () => void): void {
    this.afterCommit.push(action);
  }

  /** Writes the submission row and the events. Returns what to do after the surrounding transaction. */
  save(log: EventLog): { changed: boolean; afterCommit: ReadonlyArray<() => void> } {
    if (this.changed) {
      this.update({ version: this.current.version + 1, updatedAt: this.at, touched: this.current.origin === 'seed' });
      // A new submission must never take the place of another one that has the same number.
      const replace = this.isNew ? '' : ' ON CONFLICT (id) DO UPDATE SET body = excluded.body';
      this.sql.run(`INSERT INTO submissions (id, body) VALUES (?, ?)${replace}`, this.current.id, JSON.stringify(this.current));
    }
    if (this.events.length > 0) log.append(...this.events.map((event) => ({ ...event, insured: insuredName(this.current) })));
    return { changed: this.changed, afterCommit: this.afterCommit };
  }

  private write(statement: string, ...params: SqlValue[]): void {
    this.sql.run(statement, ...params);
    this.changed = true;
    this.forget();
  }
}

/** People can change a submission until it is decided, except while the agents are reading it. */
export function assertChangeable({ id, status }: SubmissionSummary): void {
  if (isDecided(status)) throw new ApiError('invalid_transition', `${id} already has a final decision, so it can no longer change.`);
  if (status === 'processing') throw new ApiError('conflict', `${id} is still being prepared. Wait for it to finish, then try again.`);
}

function transitionError(summary: SubmissionSummary, to: SubmissionStatus): ApiError {
  assertChangeable(summary);
  return new ApiError('invalid_transition', `${summary.id} is ${STATUS_LABEL[summary.status].toLowerCase()}, so it cannot move to ${STATUS_LABEL[to].toLowerCase()}.`);
}

export class SubmissionStore {
  constructor(
    private readonly sql: SqlStore,
    private readonly seeds: SeedHistory,
    private readonly events: EventLog,
    private readonly now: () => Date,
    private readonly onChange: (summary: SubmissionSummary) => void,
  ) {}

  /** Every submission, newest first. */
  list(): SubmissionSummary[] {
    const rows = this.sql.query<{ body: string }>('SELECT body FROM submissions').map((row) => JSON.parse(row.body) as SubmissionSummary);
    const own = new Map(rows.map((summary) => [summary.id, summary]));
    const seeded = this.seeds.index.summaries.map((summary) => own.get(summary.id) ?? summary);
    return [...rows.filter((summary) => summary.origin === 'live'), ...seeded].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt) || b.id.localeCompare(a.id));
  }

  summary(id: string): SubmissionSummary {
    const [row] = this.sql.query<{ body: string }>('SELECT body FROM submissions WHERE id = ?', id);
    const summary = row ? (JSON.parse(row.body) as SubmissionSummary) : this.seeds.summary(id);
    if (!summary) throw new ApiError('not_found', `There is no submission ${id} in this workspace.`);
    return summary;
  }

  insured(id: string): string | null {
    return insuredName(this.summary(id));
  }

  /** Size of all files that were uploaded here. */
  storedBytes(): number {
    return this.sql.query<{ total: number }>('SELECT COALESCE(SUM(LENGTH(bytes)), 0) AS total FROM document_files')[0]!.total;
  }

  /** The workspace's own records of one kind, across all submissions. */
  records<K extends keyof RecordKinds>(kind: K): Array<RecordKinds[K]> {
    return this.sql.query<{ body: string }>('SELECT body FROM records WHERE kind = ?', kind).map((row) => JSON.parse(row.body) as RecordKinds[K]);
  }

  /** Decisions recorded in this workspace, across all submissions. */
  decisions(): Decision[] {
    return this.sql.query<{ body: string }>('SELECT body FROM decisions').map((row) => JSON.parse(row.body) as Decision);
  }

  /** Hashes of the decisions, corrections and analyses stored here. Analyses are large, so they are read one at a time. */
  fingerprints(): StoredRecord[] {
    const corrections = this.sql.query<{ submission_id: string; body: string }>('SELECT submission_id, body FROM corrections');
    const versions = this.sql.query<{ submission_id: string; version: number }>('SELECT submission_id, version FROM analyses');
    return [
      ...this.decisions().map(decisionRecord),
      ...corrections.map((row) => correctionRecord(row.submission_id, JSON.parse(row.body) as FactCorrection)),
      ...versions.flatMap((row) => this.sql
        .query<{ body: string }>('SELECT body FROM analyses WHERE submission_id = ? AND version = ?', row.submission_id, row.version)
        .map(({ body }) => analysisRecord(row.submission_id, JSON.parse(body) as Analysis))),
    ];
  }

  /** Runs started in this workspace, across all submissions. */
  runs(): AgentRun[] {
    return this.sql.query<{ body: string }>('SELECT body FROM runs').map((row) => JSON.parse(row.body) as AgentRun);
  }

  async open(id: string): Promise<SubmissionFile> {
    const seed = await this.seedCase(id);
    return new SubmissionFile(this.sql, seed, this.summary(id));
  }

  /**
   * Applies `change` in one transaction. `change` is synchronous on purpose:
   * nothing can happen between the checks it makes and the rows it writes.
   */
  async edit<T>(id: string, actor: Actor, change: (file: SubmissionEditor) => T): Promise<T> {
    const seed = await this.seedCase(id);
    return this.commit(() => new SubmissionEditor(this.sql, seed, this.summary(id), actor, this.now().toISOString()), change);
  }

  create(summary: SubmissionSummary, actor: Actor, fill: (file: SubmissionEditor) => void): SubmissionSummary {
    this.commit(() => new SubmissionEditor(this.sql, null, summary, actor, this.now().toISOString(), true), fill);
    return this.summary(summary.id);
  }

  private commit<T>(open: () => SubmissionEditor, change: (file: SubmissionEditor) => T): T {
    const { result, summary, changed, afterCommit } = this.sql.transaction(() => {
      const file = open();
      const value = change(file);
      return { result: value, ...file.save(this.events), summary: file.summary };
    });
    if (changed) this.onChange(summary);
    for (const action of afterCommit) action();
    return result;
  }

  private seedCase(id: string): Promise<SeedCase | null> {
    return this.seeds.summary(id) ? this.seeds.case(id) : Promise.resolve(null);
  }
}
