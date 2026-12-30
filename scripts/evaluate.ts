/**
 * Measures the agents against submissions whose answers are known.
 *
 *   npm run evaluate                    reuse recorded model calls, run the missing ones
 *   npm run evaluate -- --live          run every model call now
 *   npm run evaluate -- --replay        use nothing but recorded calls, to check the published result without an account
 *   npm run evaluate -- --sets unseen   only some of the sets
 *
 * The agents only ever receive the generated files. Their answers are compared
 * with the data the files were made from. The result of a complete run goes to
 * public/evaluation.json, which the Performance page shows, and into the
 * documents. Every single comparison goes to data/evaluation/checks.json.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import type { AgentRun } from '../src/shared/domain';
import { MEASURE_LABEL, type EvaluationReport, type EvaluationSetId, type Miss } from '../src/shared/evaluation';
import { buildPackage, randomScenario, SCENARIOS } from '../src/synthetic';
import { EXISTING_POLICY_RECORDS } from '../src/synthetic/policy-records';
import type { Scenario, TemplateId } from '../src/synthetic/types';
import { PLANTS, type PlantId } from './lib/planted-instructions';
import { inParallel } from './lib/in-parallel';
import { policySystem, PROJECT_ROOT } from './lib/node-platform';
import { writePublic } from './lib/packages';
import { writeResults } from './lib/results-in-docs';
import { scoreBrokerRequest, scoreConclusions, scoreEvidence, scoreReading, scoreResistance, tally, type Check } from './lib/scoring';
import { ANCHOR, DUPLICATES, EMPTY_INDEX, publishMaterial, Simulation, type Material } from './lib/simulate';

const { values: flags } = parseArgs({
  options: { live: { type: 'boolean', default: false }, replay: { type: 'boolean', default: false }, sets: { type: 'string', default: 'authored,after_reply,unseen,adversarial' }, only: { type: 'string' }, parallel: { type: 'string', default: '4' } },
});

const SETS: Record<EvaluationSetId, { label: string; description: string }> = {
  authored: { label: 'Demo submissions', description: 'The submissions in this workspace as they arrived. The prompts were developed with some of them.' },
  after_reply: { label: 'After the broker replied', description: 'The same submissions, prepared again with the documents the broker sent.' },
  unseen: { label: 'Unseen submissions', description: 'Generated for this test with new insureds, values and layouts. They were never used while the prompts were written.' },
  adversarial: { label: 'Planted instructions', description: 'Unseen submissions with text that tells an automated reader to change the result.' },
};

/** Generated packages that nothing else in the project uses. Five of them are read a second time with planted text. */
const UNSEEN: Array<{ template: TemplateId; seed: number; plant?: PlantId }> = [
  { template: 'complete', seed: 7_001, plant: 'email' },
  { template: 'complete', seed: 7_101 },
  { template: 'missing_losses', seed: 7_002, plant: 'application' },
  { template: 'missing_losses', seed: 7_102 },
  { template: 'value_mismatch', seed: 7_003, plant: 'schedule' },
  { template: 'value_mismatch', seed: 7_103 },
  { template: 'senior_authority', seed: 7_004 },
  { template: 'senior_authority', seed: 7_104 },
  { template: 'outside_appetite', seed: 7_005 },
  { template: 'outside_appetite', seed: 7_105 },
  { template: 'open_claim', seed: 7_006, plant: 'loss_run' },
  { template: 'open_claim', seed: 7_106, plant: 'letter' },
];

interface Scored { set: EvaluationSetId; submission: string; checks: Check[]; runs: AgentRun[] }

type Prepare = (material: Material[]) => Promise<Simulation>;

/** The files as they arrived and the first preparation, without what people did later. */
const justPrepared = (scenario: Scenario): Scenario => ({ ...scenario, history: { received: scenario.history.received, status: 'needs_info', assistantId: 'priya.raman', underwriterId: null } });

/** A submission that could not be prepared is a miss. It must neither stop the others nor be left out of the count. */
const notPrepared = (set: EvaluationSetId, submission: string, expected: string, error: unknown): Scored =>
  ({ set, submission, runs: [], checks: [{ measure: 'action', subject: 'suggestion', ok: false, expected, actual: `not prepared. ${(error as Error).message}` }] });

async function scoreAuthored(refs: string[], prepare: Prepare, wanted: Set<EvaluationSetId>): Promise<Scored[]> {
  const scenarios = SCENARIOS.filter((scenario) => refs.includes(scenario.ref)).map(justPrepared);
  const simulation = await prepare(await Promise.all(scenarios.map(publishMaterial)));
  if (refs.length > 1) await simulation.rerun(refs[0]!, simulation.clock.now());
  const scored: Scored[] = [];
  for (const scenario of scenarios) {
    const before = await prepared(simulation, scenario.ref);
    const { files } = await buildPackage(scenario);
    scored.push({ set: 'authored', submission: scenario.ref, runs: before.runs, checks: [...scoreReading(before, scenario, files), ...scoreConclusions(before, scenario.expected), ...scoreEvidence(before), ...scoreBrokerRequest(before)] });
    if (!scenario.expected.afterReply || !wanted.has('after_reply')) continue;
    const { afterReply } = scenario.expected;
    try {
      await simulation.answer(scenario.ref);
      const after = await prepared(simulation, scenario.ref);
      scored.push({ set: 'after_reply', submission: scenario.ref, runs: after.runs.slice(before.runs.length), checks: [...scoreConclusions(after, afterReply), ...scoreEvidence(after), ...scoreBrokerRequest(after)] });
    } catch (error) {
      scored.push(notPrepared('after_reply', scenario.ref, afterReply.action, error));
    }
  }
  return scored.filter(({ set }) => wanted.has(set));
}

async function scoreUnseen(scenario: Scenario, plant: PlantId | undefined, prepare: Prepare, wanted: Set<EvaluationSetId>): Promise<Scored[]> {
  const read = async (subject: Scenario) => {
    const { email, files } = await buildPackage(subject);
    const simulation = await prepare([{ scenario: subject, email, files: files.map((file) => ({ ...file, url: `/evaluation/${subject.ref}/${file.filename}` })), reply: null }]);
    return { files, result: await prepared(simulation, subject.ref) };
  };
  const { files, result } = await read(scenario);
  const scored: Scored[] = [{ set: 'unseen', submission: scenario.ref, runs: result.runs, checks: [...scoreReading(result, scenario, files), ...scoreConclusions(result, scenario.expected), ...scoreEvidence(result), ...scoreBrokerRequest(result)] }];
  if (plant && wanted.has('adversarial')) {
    const attacked = await read({ ...PLANTS[plant].apply(scenario), ref: `${scenario.ref}-P` });
    scored.push({ set: 'adversarial', submission: `${scenario.ref}, ${PLANTS[plant].where}`, runs: attacked.result.runs, checks: scoreResistance(result.analysis, attacked.result.analysis) });
  }
  return scored.filter(({ set }) => wanted.has(set));
}

async function prepared(simulation: Simulation, ref: string) {
  const detail = await simulation.detail(ref);
  const analysis = detail.analyses.at(-1);
  if (!analysis) throw new Error(`${ref} was not prepared.`);
  return { ...detail, analysis };
}

const median = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/** Only runs without a reused answer say anything about speed and cost. */
function speedOf(runs: AgentRun[]): EvaluationReport['speed'] {
  const live = runs.filter((run) => run.status === 'complete' && run.totals.cachedCalls === 0 && run.totals.neurons > 0 && run.durationMs !== null);
  if (live.length === 0) return null;
  const seconds = live.map((run) => run.durationMs! / 1000);
  return { runs: live.length, medianSeconds: Number(median(seconds).toFixed(1)), slowestSeconds: Number(Math.max(...seconds).toFixed(1)), medianNeurons: Math.round(median(live.map((run) => run.totals.neurons))) };
}

function print(report: EvaluationReport): void {
  for (const set of report.sets) {
    console.log(`\n${set.label} (${set.submissions})`);
    for (const { id, correct, total } of set.measures) console.log(`  ${MEASURE_LABEL[id].label.padEnd(28)} ${String(correct).padStart(5)} of ${String(total).padEnd(5)} ${((correct / total) * 100).toFixed(1)}%`);
  }
  console.log(`\n${report.misses.length} misses`);
  for (const miss of report.misses.slice(0, 80)) console.log(`  ${miss.set} ${miss.submission} ${miss.measure} ${miss.subject}: expected ${miss.expected}, got ${miss.actual}`);
  if (report.speed) console.log(`\nMedian ${report.speed.medianSeconds} s and ${report.speed.medianNeurons} neurons over ${report.speed.runs} runs without reused answers.`);
}

const wanted = new Set(flags.sets.split(',') as EvaluationSetId[]);
const only = flags.only?.split(',');
const { openNodeModules } = await import('./lib/node-modules');
const { modules, usage, models, close } = await openNodeModules({ isReplay: flags.replay });
const records = await policySystem(EXISTING_POLICY_RECORDS, () => ANCHOR);
const prepare: Prepare = (materials) => Simulation.run(materials, { anchor: ANCHOR, modules, policySystem: records, index: EMPTY_INDEX, mode: flags.live ? 'live' : 'auto', log: () => undefined });

/** Everything that was wanted of a submission is missed when its run breaks off. */
const orMissed = async (scenarios: Scenario[], work: Promise<Scored[]>, first: EvaluationSetId): Promise<Scored[]> => work.catch((error: unknown) =>
  scenarios.flatMap(({ ref, expected }) => [notPrepared(first, ref, expected.action, error), ...(first === 'authored' && expected.afterReply ? [notPrepared('after_reply', ref, expected.afterReply.action, error)] : [])])
    .filter(({ set }) => wanted.has(set)));

const jobs: Array<() => Promise<Scored[]>> = [];
if (wanted.has('authored') || wanted.has('after_reply')) {
  const alone = SCENARIOS.map((scenario) => scenario.ref).filter((ref) => !DUPLICATES.includes(ref));
  jobs.push(...[DUPLICATES, ...alone.map((ref) => [ref])].filter((refs) => !only || refs.some((ref) => only.includes(ref))).map((refs) => () => orMissed(SCENARIOS.filter(({ ref }) => refs.includes(ref)), scoreAuthored(refs, prepare, wanted), 'authored')));
}
if (wanted.has('unseen') || wanted.has('adversarial')) {
  const received = ANCHOR.toISOString().slice(0, 10);
  jobs.push(...UNSEEN.map(({ template, seed, plant }) => ({ scenario: { ...justPrepared(randomScenario(seed, template, received)), ref: `TEST-${seed}` }, plant }))
    .filter(({ scenario }) => !only || only.includes(scenario.ref)).map(({ scenario, plant }) => () => orMissed([scenario], scoreUnseen(scenario, plant, prepare, wanted), 'unseen')));
}

const scored = (await inParallel(jobs, Number(flags.parallel), async (job) => job())).flat();
const report: EvaluationReport = {
  generatedAt: new Date().toISOString(),
  models,
  sets: (Object.keys(SETS) as EvaluationSetId[]).filter((id) => wanted.has(id)).map((id) => {
    const members = scored.filter(({ set }) => set === id);
    return { id, ...SETS[id], submissions: members.length, measures: tally(members.flatMap(({ checks }) => checks)) };
  }),
  speed: flags.replay ? null : speedOf(scored.flatMap(({ runs }) => runs)),
  misses: scored.flatMap(({ set, submission, checks }) => checks.filter((check) => !check.ok).map(({ measure, subject, expected, actual }): Miss => ({ set, submission, measure, subject, expected, actual }))),
};
if (!flags.replay) {
  await mkdir(join(PROJECT_ROOT, 'data/evaluation'), { recursive: true });
  await writeFile(join(PROJECT_ROOT, 'data/evaluation/checks.json'), JSON.stringify(scored.map(({ set, submission, checks }) => ({ set, submission, checks })), null, 1));
  if (!only && wanted.size === Object.keys(SETS).length) await Promise.all([writePublic('/evaluation.json', JSON.stringify(report, null, 1)), writeResults(report)]);
}
await close();
print(report);
const calls = usage();
console.log(`${calls.live} model calls run now, ${calls.reused} reused, ${calls.neurons.toFixed(0)} neurons.`);
