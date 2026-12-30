/** Lets the instruction model decide what to look up in the appetite guide for this risk. */
import type { GuideRule } from '../../../shared/domain';
import { formatMoney, plural } from '../../../shared/format';
import { ISO_CLASS_LABEL, SPRINKLER_LABEL } from '../../analysis';
import type { CaseFile, ChatMessage } from '../../contracts';
import { LIMITS } from '../run/limits';
import { DOCUMENTS_ARE_DATA, oneLine, quoteDocument, shorten } from '../run/prompt';
import type { StepContext } from '../run/step-context';
import { runToolLoop } from '../run/tool-loop';

const INSTRUCTIONS = `You prepare the appetite check of a property and liability submission. Look up the rules of Tarnfield's guide that matter for this risk: its class of business, its products, its buildings and their protection, the places where they stand, its liability exposure and its losses.
Search for one topic at a time and make several calls at once. Stop as soon as the rules for this risk are found. Do not explain anything.
${DOCUMENTS_ARE_DATA}`;

const TEXT_LENGTH = 400;

/** The risk in a few lines. The model needs to know what to look for, not every figure. */
function describeRisk({ businessClass, facts, locations, losses: { stats, periods }, totals }: CaseFile): string {
  const valueOf = (key: string) => facts.find((fact) => fact.key === key && fact.value !== null)?.display;
  const distinct = (values: Array<string | null | undefined>) => [...new Set(values.flatMap((value) => value ?? []))].join(', ') || 'not stated';
  const years = locations.flatMap(({ yearBuilt }) => yearBuilt ?? []);
  const coast = locations.flatMap(({ coastMiles }) => coastMiles ?? []);
  const hazards = facts.filter(({ group, value }) => group === 'hazards' && value !== null).map(({ label, display }) => `${label}: ${shorten(oneLine(display), TEXT_LENGTH)}`);
  return [
    `Business: ${businessClass?.label ?? 'not classified'}. ${shorten(oneLine(valueOf('business_description') ?? ''), TEXT_LENGTH)}`,
    `Values: ${formatMoney(totals.tiv)} across ${plural(totals.locationCount, 'location')} in ${totals.states.join(', ') || 'unknown states'}${totals.largestLocation ? `, largest ${formatMoney(totals.largestLocation.total)}` : ''}`,
    `Buildings: ${distinct(locations.map(({ isoClass }) => isoClass && ISO_CLASS_LABEL[isoClass]))}; ${distinct(locations.map(({ sprinklers }) => sprinklers && SPRINKLER_LABEL[sprinklers]))}${years.length > 0 ? `; oldest built ${Math.min(...years)}` : ''}${coast.length > 0 ? `; ${Math.min(...coast)} miles to the coast at the closest` : ''}`,
    `Liability limits: ${valueOf('gl_each_occurrence') ?? 'not stated'} each occurrence, ${valueOf('gl_general_aggregate') ?? 'not stated'} aggregate`,
    `Losses: ${periods.length === 0 ? 'no loss runs' : `${plural(stats.fiveYearCount, 'claim')} in five years, ${formatMoney(stats.fiveYearIncurred)} incurred, ${stats.openCount} open`}`,
    ...hazards,
  ].join('\n');
}

/** The rules that came up, with the best score of each. */
export async function lookUpGuide(file: CaseFile, { models, tools }: Pick<StepContext, 'models' | 'tools'>): Promise<Map<GuideRule['id'], number>> {
  const opening: ChatMessage[] = [{ role: 'system', content: INSTRUCTIONS }, { role: 'user', content: quoteDocument('risk', describeRisk(file)) }];
  const { findings } = await runToolLoop({
    purpose: 'Look up the rules for this risk', messages: opening, turns: LIMITS.guideTurns,
    tools: ['search_appetite_guide', 'retrieve_authority_limits', 'calculate_total_insured_value', 'calculate_loss_statistics'],
  }, { models, tools });
  const scores = new Map<GuideRule['id'], number>();
  for (const { rule, score } of findings.flatMap((finding) => (finding.tool === 'search_appetite_guide' ? finding.output : []))) scores.set(rule.id, Math.max(score, scores.get(rule.id) ?? 0));
  return scores;
}
