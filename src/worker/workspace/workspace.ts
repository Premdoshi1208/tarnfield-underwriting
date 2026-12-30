/** The Durable Object behind one visitor's workspace. It owns the database, the open browser tabs and the alarm. */
import { DurableObject } from 'cloudflare:workers';
import type { LiveMessage } from '../../shared/api';
import type { Person } from '../../shared/domain';
import type { Env } from '../env';
import { fetchedAssets } from './assets';
import { EXPIRES_AFTER_DAYS } from './bootstrap';
import { sha256 } from './canonical';
import { createWorkspace, openWorkspace, resetWorkspace, type Platform, type WorkspaceContext } from './context';
import { ApiError } from './errors';
import { humanActor } from './events';
import { logEvent } from './log';
import { api } from './routes';
import { durableSqlStore } from './sql';
import { connectModules } from './wiring';
import { WriteAllowance } from './write-allowance';

/** Set by the Worker when this visitor may have a new workspace. */
export const CREATE_WORKSPACE = 'x-tarnfield-create';
/** Set by the Worker on every request: a hash that stands for the visitor's network today. */
export const NETWORK = 'x-tarnfield-network';
/** Set on the answer when nothing is stored here, because the workspace expired or never existed. */
export const NO_WORKSPACE = 'x-tarnfield-missing';

const HOUR_MS = 3_600_000;
const RECORD_USE_EVERY_MS = 12 * HOUR_MS;
/** An alarm may take fifteen minutes and a run up to five, so no run starts later than this. */
const START_RUNS_FOR_MS = 9 * 60_000;
/**
 * On the free plan one alarm may make 1,000 calls to D1, Workers AI and other
 * objects, and a run makes up to a few hundred. The next alarm starts counting again.
 */
const RUNS_PER_ALARM = 3;

export class Workspace extends DurableObject<Env> {
  private readonly platform: Platform;
  private readonly writes: WriteAllowance;
  private network: string | null = null;
  private current: WorkspaceContext | null = null;
  private lastTurn: Promise<unknown> = Promise.resolve();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const fingerprint = sha256(ctx.id.toString());
    const scopes = { workspace: fingerprint.slice(0, 32), network: () => this.network };
    this.writes = new WriteAllowance(env.DB, scopes, () => new Date());
    this.platform = {
      sql: durableSqlStore(ctx.storage, (rows) => this.writes.count(rows)),
      assets: fetchedAssets(env.ASSETS),
      modules: connectModules(env, scopes),
      policySystem: {
        fetch: (url, init) => this.policySystem().fetch(url, init),
        reset: (records) => this.policySystem().reset(records),
        failureMode: () => this.policySystem().failureMode(),
        setFailureMode: (mode) => this.policySystem().setFailureMode(mode),
      },
      publicId: `WS-${fingerprint.slice(0, 8).toUpperCase()}`,
      now: () => new Date(),
      send: (message) => this.broadcast(message),
      wake: () => void ctx.storage.setAlarm(Date.now()),
    };
  }

  override async fetch(request: Request): Promise<Response> {
    this.network = request.headers.get(NETWORK) ?? this.network;
    const mayCreate = request.headers.has(CREATE_WORKSPACE);
    const isChange = request.method !== 'GET' && request.method !== 'HEAD';
    if (mayCreate || isChange) {
      const refusal = await this.writes.assertLeft().then(() => null, (error: unknown) => error);
      if (refusal instanceof ApiError) return refusal.toResponse();
    }
    const isFirstRequest = this.opened() === null;
    const workspace = await this.open(mayCreate);
    if (!workspace) return new Response(null, { status: 404, headers: { [NO_WORKSPACE]: '1' } });
    if (isFirstRequest && (await this.ctx.storage.getAlarm()) === null) await this.scheduleNext(workspace);
    recordUse(workspace);
    if (new URL(request.url).pathname === '/api/live') return this.acceptTab(request);
    const response = await api.fetch(request, { workspace, reset: (person: Person) => this.reset(person) });
    this.ctx.waitUntil(this.writes.report());
    return response;
  }

  override async alarm(): Promise<void> {
    const working = await this.open();
    await working?.runs.drain(new Date(Date.now() + START_RUNS_FOR_MS), RUNS_PER_ALARM);
    await this.writes.report();
    // A reset during the work has put a new generation in its place.
    const workspace = await this.open();
    if (!workspace) return;
    if (!workspace.runs.hasPending() && expiryOf(workspace) <= Date.now()) await this.expire(workspace);
    else await this.scheduleNext(workspace);
  }

  /** Completes the closing handshake. */
  override webSocketClose(socket: WebSocket): void {
    socket.close();
  }

  private async open(createIfMissing = false): Promise<WorkspaceContext | null> {
    const existing = this.opened();
    if (existing) return existing;
    return this.inTurn(async () => {
      this.current = this.opened() ?? (await openWorkspace(this.platform));
      if (!this.current && createIfMissing) {
        this.current = await createWorkspace(this.platform);
        this.ctx.waitUntil(this.platform.modules.ai.forgetOldAnswers());
      }
      return this.current;
    });
  }

  private opened(): WorkspaceContext | null {
    return this.current?.isClosed === false ? this.current : null;
  }

  private reset(person: Person): Promise<WorkspaceContext> {
    return this.inTurn(async () => {
      const workspace = this.opened();
      if (!workspace) throw new ApiError('conflict', 'The workspace is being reset already. Reload the page.');
      return (this.current = await resetWorkspace(workspace, humanActor(person)));
    });
  }

  /** Opening, creating and resetting wait for one another, so there is only ever one current generation. */
  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const turn = this.lastTurn.then(work);
    this.lastTurn = turn.catch(() => undefined);
    return turn;
  }

  private async scheduleNext(workspace: WorkspaceContext): Promise<void> {
    await this.ctx.storage.setAlarm(workspace.runs.hasPending() ? Date.now() : expiryOf(workspace));
  }

  /** Deletes this visitor's data, here and in the policy system that belongs to this workspace. */
  private expire(workspace: WorkspaceContext): Promise<void> {
    return this.inTurn(async () => {
      workspace.close();
      await this.policySystem().dispose();
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      logEvent('workspace_expired', { workspace: this.platform.publicId });
    });
  }

  private policySystem() {
    return this.env.POLICY_SYSTEM.getByName(this.ctx.id.toString());
  }

  private acceptTab(request: Request): Response {
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new ApiError('invalid_request', 'This address only accepts WebSocket connections.').toResponse();
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.send(JSON.stringify({ type: 'hello', workspaceId: this.platform.publicId } satisfies LiveMessage));
    return new Response(null, { status: 101, webSocket: client });
  }

  private broadcast(message: LiveMessage): void {
    const text = JSON.stringify(message);
    for (const socket of this.ctx.getWebSockets()) {
      try {
        socket.send(text);
      } catch {
        // This tab has just gone away. The others still get the message.
      }
    }
  }
}

const expiryOf = (workspace: WorkspaceContext): number => Date.parse(workspace.state.value.lastUsedAt) + EXPIRES_AFTER_DAYS * 24 * HOUR_MS;

/** Postpones the expiry without a database write on every request. */
function recordUse(workspace: WorkspaceContext): void {
  const now = workspace.now();
  if (now.getTime() - Date.parse(workspace.state.value.lastUsedAt) >= RECORD_USE_EVERY_MS) workspace.state.update({ lastUsedAt: now.toISOString() });
}
