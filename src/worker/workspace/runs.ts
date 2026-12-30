/**
 * Runs the agents in the background, at most two submissions at a time.
 *
 * A run is a database row, written in the same transaction as the change that
 * needs it and worked on by the object's alarm. If the object restarts, the row
 * is still there: the next alarm starts it again in mode "auto", which reuses
 * the model calls that had already finished.
 */
import type { AgentId, AgentRun, DocClassification, DocumentRecord, RunMode, RunTrigger, StepStatus } from '../../shared/domain';
import { plural } from '../../shared/format';
import { findDuplicates } from '../analysis';
import type { PipelineInput, PipelineResult } from '../contracts';
import type { WorkspaceContext } from './context';
import { canonicalJson } from './canonical';
import { statusAfterPreparation } from './correspondence';
import { SYSTEM_ACTOR } from './events';
import { errorCode, errorOrigin, logEvent } from './log';
import { PolicySystemError } from './policy-client';
import { runFailed, runFinished, runRequeued, runStarted, stepFinished } from './run-events';
import { similarityProfile } from './similar';
import type { SubmissionEditor, SubmissionFile } from './submissions';
import { summaryFields } from './summary';
import { closeTasks } from './tasks';

const MAX_PARALLEL_RUNS = 2;
const MAX_ATTEMPTS = 2;
const RUN_DEADLINE_MS = 5 * 60_000;
/** Progress is pushed to the browser often, saved seldom, and saved at once when a step ends. */
const PUSH_EVERY_MS = 250;
const SAVE_EVERY_MS = 5_000;

/** Reasons that mean something to the person who reads them. Any other is only in the log. */
const WHY_STOPPED: Record<string, string> = {
  RunTimeout: ' because it took longer than five minutes',
  interrupted: ' because the service restarted',
};

const AGENT_ORDER: readonly AgentId[] = ['intake', 'extraction', 'reconciliation', 'appetite', 'briefing', 'broker', 'verification'];

export interface RunRequest {
  trigger: RunTrigger;
  /** One sentence on why, for example "Named insured corrected by Priya Raman." */
  triggerDetail: string;
  mode: RunMode;
}

interface StoredRun {
  run: AgentRun;
  attempts: number;
}

const isActive = (run: AgentRun) => run.status === 'queued' || run.status === 'running';
const isFinished = (status: StepStatus) => status === 'complete' || status === 'failed' || status === 'skipped';

class RunTimeout extends Error {
  override name = 'RunTimeout';
}

export class RunQueue {
  /** What the running attempts last reported, by run id. Newer than the saved rows. */
  private readonly progress = new Map<string, { attempt: number; run: AgentRun }>();
  private readonly working = new Map<string, Promise<void>>();
  /** Until when, and how many, runs may still start. Nothing starts outside `drain`. */
  private allowance = { until: 0, runs: 0 };

  constructor(private readonly workspace: WorkspaceContext) {}

  /** Adds a run to the change being made. While one is under way for this submission, that one is returned instead. */
  enqueue(file: SubmissionEditor, { trigger, triggerDetail, mode }: RunRequest): AgentRun {
    const underWay = file.runs().find(isActive);
    if (underWay) return this.progress.get(underWay.id)?.run ?? underWay;
    // Counted over runs as well, because a failed run used up its number without leaving an analysis.
    const version = Math.max(0, ...file.runs().map((run) => run.analysisVersion), ...file.analyses().map((analysis) => analysis.version)) + 1;
    file.moveTo('processing');
    const run: AgentRun = {
      id: `run-${file.summary.id}-v${version}`,
      submissionId: file.summary.id,
      analysisVersion: version,
      trigger,
      triggerDetail,
      mode,
      status: 'queued',
      startedAt: file.at,
      endedAt: null,
      durationMs: null,
      startedBy: file.actor.id,
      steps: AGENT_ORDER.map((agent) => ({
        id: agent, agent, status: 'queued', startedAt: null, endedAt: null, durationMs: null, summary: '', handoff: '', evidenceCount: 0, toolCalls: [], modelCalls: [],
      })),
      totals: { modelCalls: 0, cachedCalls: 0, toolCalls: 0, inputTokens: 0, outputTokens: 0, neurons: 0 },
    };
    file.saveRun(run, 0);
    file.onCommit(() => {
      this.workspace.send({ type: 'run', run });
      this.workspace.platform.wake();
      this.startWaiting();
    });
    return run;
  }

  /** The newest run of a submission, with its latest progress. */
  latest(file: SubmissionFile): AgentRun | null {
    const run = file.runs().at(-1);
    return run ? (this.progress.get(run.id)?.run ?? run) : null;
  }

  hasPending(): boolean {
    return this.workspace.sql.query("SELECT id FROM runs WHERE status IN ('queued', 'running') LIMIT 1").length > 0;
  }

  /** Works through the queue. Starts nothing after `stopAt` and at most `limit` runs, and returns when those it started are done. */
  async drain(stopAt: Date, limit = Infinity): Promise<void> {
    for (const interrupted of this.stored('running')) {
      if (!this.working.has(interrupted.run.id)) await this.retryOrFail(interrupted.run, interrupted.attempts, 'interrupted');
    }
    this.allowance = { until: stopAt.getTime(), runs: limit };
    this.startWaiting();
    while (this.working.size > 0) await Promise.race(this.working.values());
    this.allowance = { until: 0, runs: 0 };
  }

  private startWaiting(): void {
    const { allowance } = this;
    while (!this.workspace.isClosed && allowance.runs > 0 && this.workspace.now().getTime() < allowance.until && this.working.size < MAX_PARALLEL_RUNS) {
      const next = this.stored('queued').find(({ run }) => !this.working.has(run.id));
      if (!next) return;
      allowance.runs -= 1;
      const work = this.execute(next).finally(() => {
        this.working.delete(next.run.id);
        this.startWaiting();
      });
      this.working.set(next.run.id, work);
    }
  }

  private async execute({ run: queued, attempts }: StoredRun): Promise<void> {
    const attempt = attempts + 1;
    const run: AgentRun = { ...queued, status: 'running', startedAt: this.workspace.now().toISOString() };
    try {
      this.begin(run, attempt);
      const result = await withDeadline(this.runAgents(run, attempt), RUN_DEADLINE_MS);
      await this.complete(run, attempt, result);
    } catch (error) {
      // After a reset there is nothing left to record: the submission and the run no longer exist.
      if (this.workspace.isClosed) return;
      logEvent('run_attempt_failed', { runId: run.id, attempt, code: errorCode(error), at: errorOrigin(error) });
      await this.retryOrFail(run, attempt, errorCode(error));
    } finally {
      this.progress.delete(run.id);
    }
  }

  private begin(run: AgentRun, attempt: number): void {
    this.progress.set(run.id, { attempt, run });
    this.workspace.sql.transaction(() => {
      this.save(run, attempt);
      this.workspace.events.append(this.about(run, runStarted(run, attempt)));
    });
    this.workspace.send({ type: 'run', run });
  }

  private async runAgents(run: AgentRun, attempt: number): Promise<PipelineResult> {
    const { submissions, modules, state, policy } = this.workspace;
    const file = await submissions.open(run.submissionId);
    const input = this.pipelineInput(file, run);
    const models = await modules.ai.open({ mode: run.mode, isOutage: () => state.value.demo.aiOutage });
    return modules.agents.runPipeline(input, {
      models,
      findSimilar: async (query) => findDuplicates(query, this.otherSubmissions(run.submissionId, file.scenario()?.ref)),
      lookupPolicy: ({ insured, address }) => policy.client.lookup(insured, address).catch((error: unknown) => {
        if (error instanceof PolicySystemError) return null;
        throw error;
      }),
      onProgress: this.progressReporter(run, attempt),
      now: () => this.workspace.now(),
    });
  }

  private pipelineInput(file: SubmissionFile, run: AgentRun): PipelineInput {
    return {
      submissionId: run.submissionId,
      runId: run.id,
      version: run.analysisVersion,
      receivedAt: file.summary.receivedAt,
      broker: file.summary.broker,
      documents: file.documents().flatMap((record) => {
        const parsed = file.parsedDocument(record.id);
        return parsed ? [{ record, parsed }] : [];
      }),
      guide: this.workspace.guides.current(),
      corrections: file.corrections(),
      acceptedIssues: file.acceptances(),
      earlier: file.analyses(),
      trigger: run.trigger,
      triggerDetail: run.triggerDetail,
      mode: run.mode,
      startedBy: run.startedBy,
    };
  }

  /** What duplicate detection compares with: the seeded profiles, replaced by newer ones from this workspace. */
  private otherSubmissions(submissionId: string, scenarioRef?: string | null) {
    const own = this.workspace.submissions.records('profile');
    const replaced = new Set([submissionId, ...(scenarioRef ? [scenarioRef] : []), ...own.map((profile) => profile.submissionId)]);
    return [...own.filter((profile) => profile.submissionId !== submissionId), ...this.workspace.digest.profiles.filter((profile) => !replaced.has(profile.submissionId))];
  }

  private progressReporter(run: AgentRun, attempt: number): (update: AgentRun) => void {
    const recorded = new Set<string>();
    let pushedAt = 0;
    let savedAt = this.workspace.now().getTime();
    return (update) => {
      // An attempt that ran out of time cannot be stopped, but it no longer has a say.
      if (this.workspace.isClosed || this.progress.get(run.id)?.attempt !== attempt) return;
      // The end is only announced once the analysis is stored, so until then the run counts as running.
      const current: AgentRun = { ...update, id: run.id, status: 'running', endedAt: null, durationMs: null };
      this.progress.set(run.id, { attempt, run: current });
      const now = this.workspace.now().getTime();
      const ended = current.steps.filter((step) => isFinished(step.status) && !recorded.has(step.id));
      if (ended.length > 0 || now - savedAt >= SAVE_EVERY_MS) {
        savedAt = now;
        this.workspace.sql.transaction(() => {
          this.save(current, attempt);
          this.workspace.events.append(...ended.map((step) => this.about(run, stepFinished(current, step))));
        });
        for (const step of ended) recorded.add(step.id);
      }
      if (ended.length > 0 || now - pushedAt >= PUSH_EVERY_MS) {
        pushedAt = now;
        this.workspace.send({ type: 'run', run: current });
      }
    };
  }

  private async complete(run: AgentRun, attempt: number, { analysis, run: reported, classifications }: PipelineResult): Promise<void> {
    const finished: AgentRun = { ...reported, id: run.id, status: analysis.status };
    await this.workspace.submissions.edit(run.submissionId, SYSTEM_ACTOR, (file) => {
      const previous = file.latestAnalysis();
      const classified = changedClassifications(file.documents(), classifications);
      for (const document of file.documents()) {
        const classification = classified[document.id];
        if (classification) file.put('document', document.id, { ...document, classification });
      }
      file.addAnalysis(analysis);
      file.saveRun(finished, attempt);
      file.update(summaryFields(analysis));
      const documents = file.documents();
      file.put('profile', run.submissionId, similarityProfile(file.summary, analysis, documents));
      for (const event of runFinished({ run: finished, analysis, previous, documents, classified })) file.record(event);
      file.moveTo(...statusAfterPreparation(file, analysis));
      if (analysis.recommendation) closeTasks(file, ['prepare', 'returned'], `Version ${analysis.version} is ready.`);
      file.onCommit(() => this.workspace.send({ type: 'run', run: finished }));
    });
  }

  private async retryOrFail(run: AgentRun, attempts: number, code: string): Promise<void> {
    const why = WHY_STOPPED[code] ?? '';
    if (attempts < MAX_ATTEMPTS) {
      this.workspace.sql.transaction(() => {
        this.save({ ...run, status: 'queued', mode: 'auto' }, attempts);
        this.workspace.events.append(this.about(run, runRequeued(run, attempts, why)));
      });
      return;
    }
    const last = this.progress.get(run.id)?.run ?? run;
    const endedAt = this.workspace.now().toISOString();
    const failed: AgentRun = {
      ...last,
      status: 'failed',
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(last.startedAt),
      steps: last.steps.map((step) => (isFinished(step.status) ? step : { ...step, status: step.status === 'running' ? 'failed' : 'skipped' })),
      error: `Preparation stopped after ${plural(attempts, 'attempt')}${why}. The documents and earlier versions are unchanged. Review the file by hand, or run it again.`,
    };
    await this.workspace.submissions.edit(run.submissionId, SYSTEM_ACTOR, (file) => {
      file.saveRun(failed, attempts);
      file.record(runFailed(failed, attempts));
      file.moveTo(...statusAfterPreparation(file, null));
      file.onCommit(() => this.workspace.send({ type: 'run', run: failed }));
    });
  }

  /** Progress is not a change to the submission, so it is written past the editor and leaves the version alone. */
  private save(run: AgentRun, attempts: number): void {
    this.workspace.sql.run('UPDATE runs SET status = ?, attempts = ?, body = ? WHERE id = ?', run.status, attempts, JSON.stringify(run), run.id);
  }

  private about<T extends object>(run: AgentRun, event: T): T & { submissionId: string; insured: string | null } {
    return { ...event, submissionId: run.submissionId, insured: this.workspace.submissions.insured(run.submissionId) };
  }

  private stored(status: 'queued' | 'running'): StoredRun[] {
    return this.workspace.sql
      .query<{ attempts: number; body: string }>('SELECT attempts, body FROM runs WHERE status = ? ORDER BY queued_at, id', status)
      .map((row) => ({ attempts: row.attempts, run: JSON.parse(row.body) as AgentRun }));
  }
}

function changedClassifications(documents: DocumentRecord[], reported: Record<string, DocClassification>): Record<string, DocClassification> {
  return Object.fromEntries(documents.flatMap(({ id, classification }) => {
    const next = reported[id];
    return next && canonicalJson(next) !== canonicalJson(classification) ? [[id, next]] : [];
  }));
}

function withDeadline<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new RunTimeout(`No result within ${ms} ms`)), ms);
    void work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}
