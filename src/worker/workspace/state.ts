/** Small facts about the workspace itself, kept in one database row each. */
import type { DemoState } from '../../shared/api';
import type { PolicySyncAttempt, Task } from '../../shared/domain';
import type { SeedIndex } from '../../shared/seed';
import type { OtherSubmission } from '../analysis';
import { EMPTY_CHAIN, type ChainHead } from './events';
import type { SeedSurvey } from './seeds';
import type { SqlStore } from './sql';

export interface WorkspaceState {
  schema: number;
  /** Counts resets. Every generation has an audit chain of its own. */
  generation: number;
  createdAt: string;
  lastUsedAt: string;
  personaId: string;
  demo: DemoState;
  /** Walkthrough steps that happened in the browser and were reported by it. */
  viewed: string[];
  /** False until this generation first used the policy system, which is a separate object with its own storage. */
  policySystemUsed: boolean;
}

/** The parts of the seed that every page needs, so that case files are only read when a submission is opened. */
export interface SeedDigest {
  /** Build of the seed files that this was made from. */
  generatedAt: string;
  chain: ChainHead;
  tasks: Task[];
  policyAttempts: PolicySyncAttempt[];
  profiles: OtherSubmission[];
  /** Submission id by document id. */
  documents: Record<string, string>;
}

export function digestOf(index: SeedIndex, survey: SeedSurvey): SeedDigest {
  const last = survey.chain.at(-1);
  return {
    generatedAt: index.generatedAt,
    chain: last ? { length: last.seq, hash: last.hash } : EMPTY_CHAIN,
    tasks: survey.tasks,
    policyAttempts: survey.policyAttempts,
    profiles: survey.profiles,
    documents: survey.documents,
  };
}

type MetaKey = 'state' | 'digest';

export function readMeta<T>(sql: SqlStore, key: MetaKey): T | null {
  const [row] = sql.query<{ value: string }>('SELECT value FROM meta WHERE key = ?', key);
  return row ? (JSON.parse(row.value) as T) : null;
}

export function writeMeta(sql: SqlStore, key: MetaKey, value: unknown): void {
  sql.run('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value));
}

export class StateStore {
  constructor(private readonly sql: SqlStore, private current: WorkspaceState) {}

  get value(): Readonly<WorkspaceState> {
    return this.current;
  }

  update(patch: Partial<WorkspaceState>): void {
    const next = { ...this.current, ...patch };
    writeMeta(this.sql, 'state', next);
    this.current = next;
  }
}
