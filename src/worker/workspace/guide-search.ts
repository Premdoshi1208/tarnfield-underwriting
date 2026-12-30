/** Search on the guide page. It runs with the same search as the agents and works without a model as well, on keywords alone. */
import type { GuideSearchResponse } from '../../shared/api';
import type { WorkspaceContext } from './context';

const MAX_HITS = 8;

export async function searchGuide(workspace: WorkspaceContext, query: string): Promise<GuideSearchResponse> {
  const { agents, ai } = workspace.modules;
  const started = workspace.now().getTime();
  const models = await ai.open({ mode: 'auto', isOutage: () => workspace.state.value.demo.aiOutage });
  const { hits, model } = await agents.searchGuide(query, workspace.guides.current(), { models });
  return { hits: hits.slice(0, MAX_HITS), mode: model === null ? 'keyword' : 'semantic', model, latencyMs: workspace.now().getTime() - started };
}
