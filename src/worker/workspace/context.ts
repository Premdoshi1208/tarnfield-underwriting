/**
 * One generation of a workspace and the services that share it.
 *
 * A generation starts when the workspace is created or reset. A reset closes
 * the old one, so that anything still under way in it can no longer write.
 */
import type { LiveMessage } from '../../shared/api';
import { DEFAULT_PERSONA_ID } from '../../shared/people';
import type { AssetReader } from './assets';
import { ApiError } from './errors';
import { EventLog, SYSTEM_ACTOR, type Actor, type EventDraft } from './events';
import { GuideLibrary } from './guides';
import type { Modules } from './modules';
import { PolicyDesk, type PolicySystemPort } from './policy';
import { RunQueue } from './runs';
import { hasSchema, recreateSchema, SCHEMA_VERSION } from './schema';
import { SeedHistory } from './seeds';
import type { SqlStore } from './sql';
import { digestOf, readMeta, StateStore, writeMeta, type SeedDigest, type WorkspaceState } from './state';
import { SubmissionStore } from './submissions';

/** What a workspace needs from the object it lives in. */
export interface Platform {
  sql: SqlStore;
  assets: AssetReader;
  modules: Modules;
  policySystem: PolicySystemPort;
  /** Name of the workspace for people and log lines. It cannot be used to open the workspace. */
  publicId: string;
  now(): Date;
  /** Sends a message to every open browser tab of this workspace. */
  send(message: LiveMessage): void;
  /** Asks for the queued runs to be worked on soon, outside the current request. */
  wake(): void;
}

export class WorkspaceContext {
  readonly sql: SqlStore;
  readonly state: StateStore;
  readonly events: EventLog;
  readonly submissions: SubmissionStore;
  readonly guides: GuideLibrary;
  readonly policy: PolicyDesk;
  readonly runs: RunQueue;
  private closed = false;

  constructor(readonly platform: Platform, state: WorkspaceState, readonly seeds: SeedHistory, readonly digest: SeedDigest) {
    this.sql = this.whileOpen(platform.sql);
    this.state = new StateStore(this.sql, state);
    this.events = new EventLog(this.sql, digest.chain, platform.now);
    this.submissions = new SubmissionStore(this.sql, seeds, this.events, platform.now, ({ id, version, status }) => this.send({ type: 'submission', id, version, status }));
    this.guides = new GuideLibrary(this.sql, platform.now);
    this.policy = new PolicyDesk(platform.policySystem, seeds.index.policyRecords, this.state, platform.now);
    this.runs = new RunQueue(this);
  }

  get modules(): Modules {
    return this.platform.modules;
  }

  get assets(): AssetReader {
    return this.platform.assets;
  }

  now(): Date {
    return this.platform.now();
  }

  send(message: LiveMessage): void {
    if (!this.closed) this.platform.send(message);
  }

  get isClosed(): boolean {
    return this.closed;
  }

  close(): void {
    this.closed = true;
  }

  private whileOpen(sql: SqlStore): SqlStore {
    const store = () => {
      if (this.closed) throw new ApiError('conflict', 'The workspace was reset while this was under way. Reload the page to continue.');
      return sql;
    };
    return {
      query: (statement, ...params) => store().query(statement, ...params),
      run: (statement, ...params) => store().run(statement, ...params),
      transaction: (work) => store().transaction(work),
    };
  }
}

/** Opens the stored workspace, or returns null when there is none. */
export async function openWorkspace(platform: Platform): Promise<WorkspaceContext | null> {
  if (!hasSchema(platform.sql)) return null;
  const state = readMeta<WorkspaceState>(platform.sql, 'state');
  const digest = readMeta<SeedDigest>(platform.sql, 'digest');
  if (!state || !digest) return null;
  if (state.schema === SCHEMA_VERSION) {
    const seeds = await SeedHistory.load(platform.assets, new Date(state.createdAt));
    if (seeds.index.generatedAt === digest.generatedAt) return new WorkspaceContext(platform, state, seeds, digest);
  }
  const generation = state.generation + 1;
  return startGeneration(platform, generation, {
    type: 'workspace.reset', actor: SYSTEM_ACTOR, summary: `The demo data was updated, so the workspace started again. This is generation ${generation}.`, data: { generation },
  });
}

export function createWorkspace(platform: Platform): Promise<WorkspaceContext> {
  return startGeneration(platform, 1, { type: 'workspace.created', actor: SYSTEM_ACTOR, summary: 'Demo workspace created with synthetic history.', data: { generation: 1 } });
}

/** Starts over from the original data. The first event of the new chain names the head of the one it replaces. */
export async function resetWorkspace(workspace: WorkspaceContext, actor: Actor): Promise<WorkspaceContext> {
  const generation = workspace.state.value.generation + 1;
  const next = await startGeneration(workspace.platform, generation, {
    type: 'workspace.reset', actor,
    summary: `${actor.name} reset the workspace. Generation ${generation} starts from the original data with a new audit chain.`,
    data: { generation, replacedChain: workspace.events.head() },
  }, () => workspace.close());
  next.send({ type: 'reset' });
  return next;
}

/** Reads the seed before it touches the database, so a failure there leaves the old generation as it was. */
async function startGeneration(platform: Platform, generation: number, firstEvent: EventDraft, closePrevious: () => void = () => undefined): Promise<WorkspaceContext> {
  const createdAt = platform.now();
  const seeds = await SeedHistory.load(platform.assets, createdAt);
  const digest = digestOf(seeds.index, await seeds.survey());
  const state: WorkspaceState = {
    schema: SCHEMA_VERSION,
    generation,
    createdAt: createdAt.toISOString(),
    lastUsedAt: createdAt.toISOString(),
    personaId: DEFAULT_PERSONA_ID,
    demo: { aiOutage: false, policyOutage: 'none' },
    viewed: [],
    policySystemUsed: false,
  };
  platform.sql.transaction(() => {
    recreateSchema(platform.sql);
    writeMeta(platform.sql, 'state', state);
    writeMeta(platform.sql, 'digest', digest);
    new EventLog(platform.sql, digest.chain, platform.now).append(firstEvent);
    closePrevious();
  });
  return new WorkspaceContext(platform, state, seeds, digest);
}
