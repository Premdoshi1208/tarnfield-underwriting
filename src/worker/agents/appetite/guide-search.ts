/** Finds rules of the appetite guide. The agents, the question box and the search on the guide page all use this. */
import type { GuideVersion } from '../../../shared/domain';
import type { AgentsModule, GuideSearch, ModelGateway } from '../../contracts';
import { createTextSearch } from '../run/text-search';

/** Rules far behind the best match are noise. */
const LEAST_SHARE_OF_BEST = 0.5;

export function createGuideSearch({ rules }: GuideVersion, models: ModelGateway): (query: string) => Promise<GuideSearch> {
  const search = createTextSearch('the appetite guide', rules, models);
  return async (query) => {
    const { scores, model } = await search(query);
    const best = Math.max(0, ...scores.map(({ score }) => score));
    const hits = rules
      .map(({ id }, position) => ({ ruleId: id, ...scores[position]! }))
      .filter(({ score }) => score > 0 && score >= best * LEAST_SHARE_OF_BEST)
      .sort((a, b) => b.score - a.score || a.ruleId.localeCompare(b.ruleId));
    return { hits, model };
  };
}

export const searchGuide: AgentsModule['searchGuide'] = (query, guide, { models }) => createGuideSearch(guide, models)(query);
