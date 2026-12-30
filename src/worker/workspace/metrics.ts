import type { Metrics } from '../../shared/domain';
import { allDecisions, auditTrail } from './audit';
import type { WorkspaceContext } from './context';

/** Collects what the figures are computed from: the seeded history and everything recorded here. */
export async function workspaceMetrics(workspace: WorkspaceContext): Promise<Metrics> {
  const { computeMetrics } = await workspace.modules.reporting();
  return computeMetrics({
    summaries: workspace.submissions.list(),
    events: await auditTrail(workspace),
    runs: workspace.submissions.runs(),
    decisions: await allDecisions(workspace),
    rules: workspace.guides.current(),
    baselineWeekly: workspace.seeds.index.baselineWeekly,
    now: workspace.now(),
  });
}
