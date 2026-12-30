/** Keeps the record of a run and reports every change at the moment it happens. */
import type { AgentId, AgentRun, AgentStep, ModelCallRecord, ToolCallRecord } from '../../../shared/domain';
import { ModelUnavailableError } from '../../ai';
import type { ModelFailureReason, PipelineDeps, PipelineInput } from '../../contracts';

export const AGENT_ORDER: readonly AgentId[] = ['intake', 'extraction', 'reconciliation', 'appetite', 'briefing', 'broker', 'verification'];

/** What an agent says about its own work. */
export interface StepReport {
  /** One line of facts for the people who follow the run. */
  summary: string;
  /** What the next agent receives. */
  handoff: string;
  evidenceCount: number;
}

/** What an agent uses to put its work on record. */
export interface StepLog {
  modelCall(record: ModelCallRecord): Promise<void>;
  toolCall(record: Omit<ToolCallRecord, 'id'>): Promise<void>;
  /** Uses the fallback when no model answers. The step then counts as failed, because something it should have done is missing. */
  attempt<T>(work: () => Promise<T>, fallback: () => T | Promise<T>): Promise<T>;
  /** The same for an extra look that a complete result does not depend on. */
  attemptExtra<T>(work: () => Promise<T>, fallback: () => T | Promise<T>): Promise<T>;
}

const WHAT_FAILED: Record<ModelFailureReason, string> = {
  outage: 'The AI models are not available.',
  budget: "Today's allowance for AI models is used up.",
  timeout: 'An AI model took too long to answer.',
  invalid_output: 'An AI model gave an answer that could not be used.',
  error: 'A request to an AI model failed.',
};

const queued = (agent: AgentId): AgentStep => ({
  id: agent, agent, status: 'queued', startedAt: null, endedAt: null, durationMs: null, summary: '', handoff: '', evidenceCount: 0, toolCalls: [], modelCalls: [],
});

function totalsOf(steps: AgentStep[]): AgentRun['totals'] {
  const calls = steps.flatMap((step) => step.modelCalls);
  const sum = (count: 'inputTokens' | 'outputTokens' | 'neurons') => calls.reduce((total, call) => total + call[count], 0);
  return {
    modelCalls: calls.length,
    cachedCalls: calls.filter((call) => call.mode === 'cached').length,
    toolCalls: steps.reduce((total, step) => total + step.toolCalls.length, 0),
    inputTokens: sum('inputTokens'),
    outputTokens: sum('outputTokens'),
    neurons: sum('neurons'),
  };
}

export class RunTracker {
  private run: AgentRun;
  private readonly started = performance.now();

  constructor(input: PipelineInput, private readonly deps: Pick<PipelineDeps, 'onProgress' | 'now'>) {
    this.run = {
      id: input.runId, submissionId: input.submissionId, analysisVersion: input.version, trigger: input.trigger, triggerDetail: input.triggerDetail, mode: input.mode,
      status: 'running', startedAt: this.now(), endedAt: null, durationMs: null, startedBy: input.startedBy, steps: AGENT_ORDER.map(queued), totals: totalsOf([]),
    };
  }

  /** The step is "running" for exactly as long as the work takes. An agent that is asked again continues its own step. */
  async step<T extends StepReport>(agent: AgentId, work: (log: StepLog) => Promise<T>): Promise<T> {
    const started = performance.now();
    const failures: ModelUnavailableError[] = [];
    const orElse = (whenUnavailable: (error: ModelUnavailableError) => void): StepLog['attempt'] => async (attempted, fallback) => {
      try {
        return await attempted();
      } catch (error) {
        if (!(error instanceof ModelUnavailableError)) throw error;
        whenUnavailable(error);
        return fallback();
      }
    };
    await this.update(agent, ({ error: _earlier, ...step }) => ({ ...step, status: 'running', startedAt: step.startedAt ?? this.now(), endedAt: null }));

    const report = await work({
      modelCall: (record) => this.update(agent, (step) => ({ ...step, modelCalls: [...step.modelCalls, record] })),
      toolCall: (record) => this.update(agent, (step) => ({ ...step, toolCalls: [...step.toolCalls, { id: `${agent}-${step.toolCalls.length + 1}`, ...record }] })),
      attempt: orElse((error) => failures.push(error)),
      attemptExtra: orElse(() => undefined),
    });

    const [failure] = failures;
    const { summary, handoff, evidenceCount } = report;
    await this.update(agent, (step) => ({
      ...step, summary, handoff, evidenceCount, status: failure ? 'failed' : 'complete', endedAt: this.now(), durationMs: (step.durationMs ?? 0) + Math.round(performance.now() - started),
      ...(failure ? { error: `${WHAT_FAILED[failure.reason]}${summary ? ` ${summary}` : ''}` } : {}),
    }));
    return report;
  }

  skip(agent: AgentId, why: string): Promise<void> {
    return this.update(agent, (step) => ({ ...step, status: 'skipped', summary: why }));
  }

  /** Back in the queue while another agent repairs what this one found. */
  wait(agent: AgentId, why: string): Promise<void> {
    return this.update(agent, (step) => ({ ...step, status: 'queued', summary: why }));
  }

  hasFailed(...agents: AgentId[]): boolean {
    return this.run.steps.some((step) => agents.includes(step.agent) && step.status === 'failed');
  }

  async end(status: 'complete' | 'partial' | 'failed'): Promise<AgentRun> {
    this.run = { ...this.run, status, endedAt: this.now(), durationMs: Math.round(performance.now() - this.started) };
    await this.deps.onProgress(this.run);
    return this.run;
  }

  /** Every report is a new object, so what was handed out before never changes. */
  private async update(agent: AgentId, change: (step: AgentStep) => AgentStep): Promise<void> {
    const steps = this.run.steps.map((step) => (step.agent === agent ? change(step) : step));
    this.run = { ...this.run, steps, totals: totalsOf(steps) };
    await this.deps.onProgress(this.run);
  }

  private now(): string {
    return this.deps.now().toISOString();
  }
}
