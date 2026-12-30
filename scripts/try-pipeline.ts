/**
 * Prepares one fictional submission with the real models and prints everything
 * that the agents found, next to what they should have found.
 *
 *   npx tsx scripts/try-pipeline.ts SUB-10482
 *   npx tsx scripts/try-pipeline.ts SUB-10479 --reply        also delivers the broker's answer
 *   npx tsx scripts/try-pipeline.ts SUB-10482 --live         reuses no recorded model call
 *   npx tsx scripts/try-pipeline.ts SUB-10482 --replay       uses nothing but recorded model calls
 *   npx tsx scripts/try-pipeline.ts SUB-10482 --ask "What is still missing?"
 */
import { parseArgs } from 'node:util';
import type { AgentRun, Analysis, CitedStatement, SourceRef } from '../src/shared/domain';
import { formatMoney } from '../src/shared/format';
import { personById } from '../src/shared/people';
import { buildPackage, SCENARIOS } from '../src/synthetic';
import { EXISTING_POLICY_RECORDS } from '../src/synthetic/policy-records';
import type { Scenario } from '../src/synthetic/types';
import { policySystem } from './lib/node-platform';
import { scoreBrokerRequest, scoreConclusions, scoreEvidence, scoreReading, type Check } from './lib/scoring';
import { ANCHOR, EMPTY_INDEX, publishMaterial, Simulation } from './lib/simulate';

const { values: flags, positionals: [ref = ''] } = parseArgs({
  allowPositionals: true,
  options: { reply: { type: 'boolean', default: false }, live: { type: 'boolean', default: false }, replay: { type: 'boolean', default: false }, ask: { type: 'string', multiple: true, default: [] }, misses: { type: 'boolean', default: false } },
});

const place = ({ filename, page, sheet, cell }: SourceRef): string => `${filename}${page ? ` p.${page}` : ''}${sheet ? ` ${sheet}!${cell}` : ''}`;
const section = (title: string, lines: string[]): void => console.log([`\n${title.toUpperCase()}`, ...(lines.length > 0 ? lines : ['none'])].join('\n  '));
const cited = ({ text, cites, verification, supportProbability }: CitedStatement): string => `${text} [${cites.join(', ')}] ${verification}${supportProbability === undefined ? '' : ` ${supportProbability.toFixed(2)}`}`;

function printRun({ steps, totals, durationMs, status }: AgentRun): void {
  section('Run', steps.map((step) => [
    `${step.agent.padEnd(14)} ${step.status.padEnd(8)} ${((step.durationMs ?? 0) / 1000).toFixed(1).padStart(5)} s  ${String(step.modelCalls.length).padStart(2)} model calls  ${step.modelCalls.reduce((sum, call) => sum + call.neurons, 0).toFixed(1).padStart(6)} neurons  ${step.error ?? step.summary}`,
    ...step.toolCalls.map((call) => `${''.padEnd(16)}${call.initiatedBy === 'model' ? 'model' : 'agent'} used ${call.tool}(${call.input}): ${call.output}${call.ok ? '' : ' (refused)'}`),
    ...step.modelCalls.filter((call) => !call.ok || call.attempts > 1).map((call) => `${''.padEnd(16)}${call.purpose}: ${call.attempts} attempts${call.error ? `, ${call.error}` : ''}`),
  ].join('\n  ')));
  console.log(`  ${status} in ${((durationMs ?? 0) / 1000).toFixed(1)} s, ${totals.modelCalls} model calls of which ${totals.cachedCalls} reused, ${totals.toolCalls} tool calls, ${totals.neurons.toFixed(1)} neurons`);
}

function printAnalysis({ businessClass, facts, locations, losses, totals, issues, rules, briefing, recommendation, verification, brokerDraft, duplicates, policyMatches }: Analysis): void {
  section('Facts', facts.map((fact) => `${fact.key.padEnd(24)} ${fact.status.padEnd(9)} ${fact.confidence?.toFixed(2) ?? '   -'}  ${fact.display.slice(0, 110)}  <${fact.sources.map(place).join('; ')}>${fact.alternates.length > 0 ? `  also: ${fact.alternates.map((other) => `${other.display.slice(0, 60)} (${place(other.source)})`).join('; ')}` : ''}`));
  section('Locations', locations.map((row) => `${row.id} ${row.name ?? '-'} | ${[row.address, row.city, row.state, row.zip].join(', ')} | ${formatMoney(row.building)} + ${formatMoney(row.contents)} + ${formatMoney(row.businessIncome)} = ${formatMoney(row.computedTotal)} | ${row.construction} (${row.isoClass}) | ${row.yearBuilt} roof ${row.roofYear} | ${row.occupancy} | sprinklers ${row.sprinklers} | ${row.alarm} | coast ${row.coastMiles} | flood ${row.floodZone}`));
  section('Loss runs', [
    ...losses.periods.map((period) => `${period.carrier}, ${period.from} to ${period.to}, valued ${period.valuationDate}, printed ${period.printedCount} claims ${formatMoney(period.printedIncurred)} <${place(period.source)}>`),
    ...losses.claims.map((claim) => `${claim.id} ${claim.claimNumber} ${claim.dateOfLoss} ${claim.line} | ${claim.description} (${claim.cause}) | paid ${claim.paid} reserve ${claim.reserved} incurred ${claim.incurred} ${claim.status}${claim.verified ? '' : ' NOT VERIFIED'}`),
    `${losses.stats.fiveYearCount} claims in five years, ${formatMoney(losses.stats.fiveYearIncurred)}, ${losses.stats.openCount} open, gaps: ${losses.stats.gaps.map((gap) => gap.label).join('; ') || 'none'}`,
  ]);
  section('Conclusions', [
    `Class: ${businessClass ? `${businessClass.label} (${businessClass.probability.toFixed(2)})` : 'unknown'}`,
    `Total: ${formatMoney(totals.tiv)}, declared ${formatMoney(totals.declaredTiv)}, printed on the schedule ${formatMoney(totals.scheduleStatedTiv)}`,
    ...duplicates.map((other) => `Duplicate: ${other.submissionId} ${other.insured} ${other.score}`),
    ...policyMatches.map((match) => `Policy: ${match.recordId} ${match.insured} ${match.status}`),
    ...issues.map((issue) => `${issue.status} ${issue.severity} ${issue.code}${issue.probability === undefined ? '' : ` ${issue.probability.toFixed(2)}`}: ${issue.title}. ${issue.detail}`),
    ...rules.filter((rule) => rule.outcome !== 'satisfied' && rule.outcome !== 'not_applicable').map((rule) => `${rule.outcome} ${rule.ruleId} ${rule.title}${rule.probability === undefined ? '' : ` ${rule.probability.toFixed(2)}`}: ${rule.explanation}`),
    `Not triggered: ${rules.filter((rule) => rule.outcome === 'satisfied' || rule.outcome === 'not_applicable').map((rule) => `${rule.ruleId}${rule.probability === undefined ? '' : ` ${rule.probability.toFixed(2)}`}`).join(', ')}`,
    `Found by the guide search: ${rules.filter((rule) => rule.retrievalScore !== undefined).map((rule) => rule.ruleId).join(', ') || 'none'}`,
  ]);
  if (recommendation) section('Suggestion', [`${recommendation.action}, ${recommendation.requiredAuthority}, model proposed ${recommendation.modelAction}. ${recommendation.summary}`, ...recommendation.rationale.map(cited), ...recommendation.nextSteps.map((step) => `Next: ${step}`)]);
  if (briefing) section('Briefing', [briefing.headline, ...(['overview', 'exposure', 'claims', 'positives', 'concerns'] as const).flatMap((part) => briefing[part].map((statement) => `${part}: ${cited(statement)}`))]);
  if (verification) section('Verification', [`${verification.status}, ${verification.statementsSupported} of ${verification.statementsChecked} clearly supported, ${verification.repairRounds} rounds`, ...verification.checks.map((check) => `${check.status} ${check.label}: ${check.detail}`), ...verification.statementsRemoved.map(({ text, reason }) => `removed: ${text} (${reason})`)]);
  if (brokerDraft) section('Request to the broker', [`${brokerDraft.subject} (${brokerDraft.model ?? 'standard texts'}, ${brokerDraft.verification.status} ${brokerDraft.verification.notes.join(' ')})`, ...brokerDraft.body.split('\n')]);
}

function compare(checks: Check[]): void {
  const misses = checks.filter((check) => !check.ok);
  section(`Compared with the known answers: ${checks.length - misses.length} of ${checks.length}`, misses.map(({ measure, subject, expected, actual }) => `${measure} ${subject}: expected ${expected}, got ${actual}`));
}

const scenario = SCENARIOS.find((candidate) => candidate.ref === ref || candidate.id === ref);
if (!scenario) throw new Error(`There is no submission ${ref}.`);
const arrived: Scenario = { ...scenario, history: { received: scenario.history.received, status: 'needs_info', assistantId: 'priya.raman', underwriterId: null } };

const { openNodeModules } = await import('./lib/node-modules');
const { modules, usage, close } = await openNodeModules({ isReplay: flags.replay });
const records = await policySystem(EXISTING_POLICY_RECORDS, () => ANCHOR);
const simulation = await Simulation.run([await publishMaterial(arrived)], { anchor: ANCHOR, modules, policySystem: records, index: EMPTY_INDEX, mode: flags.live ? 'live' : 'auto', log: () => undefined });

async function show(title: string, check: (prepared: { analysis: Analysis } & Awaited<ReturnType<Simulation['detail']>>) => Promise<Check[]>): Promise<void> {
  const detail = await simulation.detail(arrived.ref);
  const [analysis, run] = [detail.analyses.at(-1), detail.runs.at(-1)];
  console.log(`\n=== ${arrived.ref} ${arrived.insured.legalName}, ${title}`);
  if (run && !flags.misses) printRun(run);
  if (!analysis) return console.log(`No analysis. ${run?.error ?? ''}`);
  if (!flags.misses) printAnalysis(analysis);
  compare(await check({ ...detail, analysis }));
}

await show('as it arrived', async (prepared) => [
  ...scoreReading(prepared, arrived, (await buildPackage(arrived)).files), ...scoreConclusions(prepared, arrived.expected), ...scoreEvidence(prepared), ...scoreBrokerRequest(prepared),
]);
if (flags.reply && arrived.expected.afterReply) {
  const { afterReply } = arrived.expected;
  await simulation.answer(arrived.ref);
  await show('after the reply', async (prepared) => [...scoreConclusions(prepared, afterReply), ...scoreEvidence(prepared), ...scoreBrokerRequest(prepared)]);
}
for (const question of flags.ask) {
  const { statements, sources, toolCalls, answered } = await simulation.ask(arrived.ref, personById('priya.raman')!, question);
  section(question, [answered ? 'answered' : 'not answered', ...statements.map(({ text, cites }) => `${text} [${cites.join(', ')}]`), ...sources.map(({ id, label, ref: source }) => `${id}: ${label}${source ? ` <${place(source)}>` : ''}`), ...toolCalls.map(({ tool, input, output }) => `${tool}(${input}): ${output}`)]);
}
const { live, reused, neurons } = usage();
console.log(`\n${live} model calls run now, ${reused} reused, ${neurons.toFixed(1)} neurons.`);
await close();
