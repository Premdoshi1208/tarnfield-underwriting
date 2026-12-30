/** Whether the agents can call models right now, and how much of today's free allowance is left. */
import type { AiStatus, RunMode } from '../../shared/domain';
import { usageState } from '../ai/limits';
import type { ModelFailureReason } from '../contracts';
import type { WorkspaceContext } from './context';
import { ApiError } from './errors';

const MODELS: AiStatus['models'] = [
  { id: '@cf/cloudflare/clef-flash', label: 'Clef Flash', task: 'Classifying and judging' },
  { id: '@cf/cloudflare/clairic-flash', label: 'Clairic Flash', task: 'Extracting values' },
  { id: '@cf/google/gemma-4-26b-a4b-it', label: 'Gemma 4 26B', task: 'Reading tables and writing' },
  { id: '@cf/google/embeddinggemma-2', label: 'EmbeddingGemma 2', task: 'Searching the guide' },
];

export async function aiStatus(workspace: WorkspaceContext): Promise<AiStatus> {
  const { usage, limits } = workspace.modules.ai;
  const used = await usage();
  return {
    state: workspace.state.value.demo.aiOutage ? 'outage_simulated' : usageState(used, limits) === 'used_up' ? 'limited' : 'available',
    models: MODELS,
    budget: { workspaceUsed: used.workspace, workspaceLimit: limits.workspace, globalUsed: used.global, globalLimit: limits.global, resetsAt: nextMidnight(workspace.now()) },
  };
}

/**
 * Documents that arrive are read with live calls, even if the same files were
 * read before. Once half of today's allowance is used, recorded answers are
 * reused instead, so that the demo still works at the end of a busy day.
 */
export async function modeForNewDocuments(workspace: WorkspaceContext): Promise<RunMode> {
  const { usage, limits } = workspace.modules.ai;
  return usageState(await usage(), limits) === 'available' ? 'live' : 'auto';
}

function nextMidnight(now: Date): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString();
}

const EXPLANATION: Record<ModelFailureReason, string> = {
  outage: 'The AI outage is switched on in the demo controls. Switch it off on the Integrations page to ask questions again.',
  budget: "Today's free model allowance is used up. It starts again at 00:00 UTC. Everything prepared earlier stays available.",
  timeout: 'The model took too long to answer. Try again in a moment.',
  invalid_output: 'The model did not give a usable answer. Try again, or word the question differently.',
  error: 'The model could not be reached. Try again in a moment.',
};

/** Turns a failed model call into a message for the person who asked. Any other error is returned as it is. */
export function explainModelFailure(error: unknown): unknown {
  const reason = modelFailureReason(error);
  return reason === null ? error : new ApiError(reason === 'budget' ? 'budget_exhausted' : 'ai_unavailable', EXPLANATION[reason]);
}

export function modelFailureReason(error: unknown): ModelFailureReason | null {
  const reason = error instanceof Error && 'reason' in error ? error.reason : null;
  return typeof reason === 'string' && Object.hasOwn(EXPLANATION, reason) ? (reason as ModelFailureReason) : null;
}
