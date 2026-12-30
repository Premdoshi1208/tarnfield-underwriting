/**
 * Builds the demo data: documents, analyses, history and sample packages.
 *
 *   npm run seed                      reuse recorded model calls, run the missing ones
 *   npm run seed -- --live            run every model call now
 *   npm run seed -- --replay          use nothing but recorded calls, without an account
 *   npm run seed -- --only SUB-10479  rebuild some submissions and keep the others
 *
 * Nothing here is written by hand. The files are generated from the scenarios
 * and every analysis comes from the real agents reading those files.
 */
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { strToU8, zipSync } from 'fflate';
import type { SamplePackage, SeedCase, SeedIndex } from '../src/shared/seed';
import { buildPackage, randomScenario, SCENARIOS } from '../src/synthetic';
import { EXISTING_POLICY_RECORDS } from '../src/synthetic/policy-records';
import type { TemplateId } from '../src/synthetic/types';
import { inParallel } from './lib/in-parallel';
import { policySystem, PUBLIC_DIR, SettableClock } from './lib/node-platform';
import { publishFiles, writePublic } from './lib/packages';
import { ANCHOR, DUPLICATES, EMPTY_INDEX, publishMaterial, Simulation } from './lib/simulate';

const { values: flags } = parseArgs({
  options: { live: { type: 'boolean', default: false }, replay: { type: 'boolean', default: false }, only: { type: 'string' }, parallel: { type: 'string', default: '6' }, 'files-only': { type: 'boolean', default: false } },
});

const CASES = join(PUBLIC_DIR, 'seed/cases');

/** Volumes before Tarnfield, spread around the averages the client gave: 1,200 submissions a month and three working days to a first response. */
function baselineWeekly(): SeedIndex['baselineWeekly'] {
  const received = [271, 284, 266, 291, 279, 262, 288, 295, 274, 283, 201, 158];
  const backlog = [12, 5, -8, 14, 3, -11, 9, 16, -6, 7, -19, -24];
  const days = [2.9, 3.0, 3.1, 3.0, 3.2, 2.9, 3.0, 3.3, 3.1, 3.0, 2.8, 2.7];
  const monday = new Date(ANCHOR);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return received.map((count, index) => {
    const start = new Date(monday);
    start.setUTCDate(start.getUTCDate() - 7 * (received.length - index));
    return { weekStart: start.toISOString().slice(0, 10), received: count, decided: count - backlog[index]!, averageFirstResponseDays: days[index]! };
  });
}

const SAMPLES: Array<{ id: string; ref?: string; template: TemplateId; seed: number; title: string; description: string; scan?: boolean }> = [
  { id: 'complete', ref: 'SUB-10488', template: 'complete', seed: 41, title: 'Complete submission', description: 'Everything an underwriter needs, inside standard authority.' },
  { id: 'missing-losses', ref: 'SUB-10479', template: 'missing_losses', seed: 3, title: 'Missing loss history', description: 'The loss runs do not cover five years, so a broker request is needed.' },
  { id: 'value-mismatch', ref: 'SUB-10485', template: 'value_mismatch', seed: 57, title: 'Values that do not reconcile', description: 'The application and the schedule of values disagree.' },
  { id: 'senior-authority', ref: 'SUB-10486', template: 'senior_authority', seed: 88, title: 'Above standard authority', description: 'A larger schedule that needs a senior underwriter.' },
  { id: 'scanned-losses', template: 'open_claim', seed: 12, title: 'Scanned loss run, open claim', description: 'The loss run is a scan without a text layer, read with OCR.', scan: true },
];

async function buildSamples(): Promise<void> {
  const samples = await Promise.all(SAMPLES.map(async ({ id, ref, template, seed, title, description, scan }): Promise<SamplePackage> => {
    const scenario = ref ? structuredClone(SCENARIOS.find((candidate) => candidate.ref === ref)!) : randomScenario(seed, template, ANCHOR.toISOString().slice(0, 10));
    if (scan) scenario.lossRuns = scenario.lossRuns.map((lossRun) => ({ ...lossRun, scanned: true }));
    const { email, files } = await buildPackage(scenario);
    const published = await publishFiles(`/samples/${id}`, files);
    const letter = `From: ${email.fromName} <${email.from}>\nCompany: ${email.company}\nTo: ${email.to}\nSubject: ${email.subject}\n\n${email.body}\n`;
    const zipUrl = `/samples/tarnfield-sample-${id}.zip`;
    await writePublic(zipUrl, zipSync({ 'Broker email.txt': strToU8(letter), ...Object.fromEntries(published.map((file) => [file.filename, file.bytes])) }, { mtime: ANCHOR }));
    return {
      id, title, description, insured: scenario.insured.legalName, broker: email.company,
      email: { from: email.from, fromName: email.fromName, company: email.company, subject: email.subject, body: email.body },
      files: published.map(({ filename, mime, bytes, url, ocrUrl }) => ({ filename, mime, bytes: bytes.length, url, ...(ocrUrl ? { ocrUrl } : {}) })),
      zipUrl,
      scenario,
    };
  }));
  await writePublic('/samples/index.json', JSON.stringify(samples, null, 1));
}

async function main(): Promise<void> {
  const only = flags.only?.split(',');
  const wanted = SCENARIOS.filter(({ ref }) => !only || only.includes(ref) || (DUPLICATES.includes(ref) && only.some((id) => DUPLICATES.includes(id))));
  if (!only) {
    if (!flags['files-only']) await rm(join(PUBLIC_DIR, 'seed'), { recursive: true, force: true });
    await rm(join(PUBLIC_DIR, 'samples'), { recursive: true, force: true });
  }
  const [materials] = await Promise.all([inParallel(wanted, 8, publishMaterial), only ? null : buildSamples()]);
  console.log(`${materials.reduce((sum, m) => sum + m.files.length + (m.reply?.files.length ?? 0), 0)} documents for ${materials.length} submissions.`);
  if (flags['files-only']) return;

  const { openNodeModules } = await import('./lib/node-modules');
  const { modules, usage, models, close } = await openNodeModules({ isReplay: flags.replay });
  const policyClock = new SettableClock();
  let policyNow = policyClock.now;
  const pas = await policySystem(EXISTING_POLICY_RECORDS, () => policyNow());
  const options = { anchor: ANCHOR, modules, policySystem: pas, index: EMPTY_INDEX, mode: flags.live ? 'live' as const : 'auto' as const };

  const pair = materials.filter((m) => DUPLICATES.includes(m.scenario.ref));
  const groups = [...(pair.length > 0 ? [pair] : []), ...materials.filter((m) => !pair.includes(m)).map((m) => [m])];
  const simulations = await inParallel(groups, Number(flags.parallel), async (group) => {
    const simulation = await Simulation.run(group, { ...options, log: (line) => console.log(`  ${line}`) });
    if (group === pair) await simulation.rerun(DUPLICATES[0]!, new Date(simulation.clock.now().getTime() + 20 * 60_000));
    return { simulation, refs: group.map((m) => m.scenario.ref) };
  });

  // One at a time and in the order of the decisions, because the policy system numbers its records.
  const decided = await Promise.all(simulations.flatMap(({ simulation, refs }) => refs.map(async (ref) => ({ simulation, ref, at: (await simulation.detail(ref)).summary.decidedAt }))));
  for (const { simulation, ref } of decided.filter((d) => d.at !== null).sort((a, b) => a.at!.localeCompare(b.at!))) {
    policyNow = simulation.clock.now;
    await simulation.sync(ref);
  }

  const mismatches: string[] = [];
  await mkdir(CASES, { recursive: true });
  for (const { simulation, refs } of simulations) {
    for (const ref of refs) {
      const expected = SCENARIOS.find((scenario) => scenario.ref === ref)!.history.status;
      const seed = await simulation.export(ref);
      if (seed.summary.status !== expected) mismatches.push(`${ref} is ${seed.summary.status}, the scenario says ${expected}`);
      await writeFile(join(CASES, `${ref}.json`), JSON.stringify(seed));
    }
  }

  const cases = await Promise.all((await readdir(CASES)).filter((name) => name.endsWith('.json')).map(async (name) => JSON.parse(await readFile(join(CASES, name), 'utf8')) as SeedCase));
  const previous = only ? (JSON.parse(await readFile(join(PUBLIC_DIR, 'seed/index.json'), 'utf8').catch(() => '{}')) as Partial<SeedIndex>) : {};
  const { PolicyClient } = await import('../src/worker/workspace/policy-client');
  const records = await new PolicyClient(pas, { now: () => ANCHOR }).records();
  const index: SeedIndex = {
    schema: 1,
    generatedAt: new Date().toISOString(),
    anchor: ANCHOR.toISOString(),
    summaries: cases.map((c) => c.summary).sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)),
    policyRecords: only && previous.policyRecords ? mergeRecords(previous.policyRecords, records) : records,
    eventCounts: Object.fromEntries(cases.map((c) => [c.summary.id, c.events.length])),
    baselineWeekly: baselineWeekly(),
    models,
  };
  await writePublic('/seed/index.json', JSON.stringify(index));

  await close();
  const calls = usage();
  console.log(`${cases.length} submissions. ${calls.live} model calls run now, ${calls.reused} reused, ${calls.neurons.toFixed(0)} neurons.`);
  if (mismatches.length > 0) {
    console.error(`Different from the scenario:\n  ${mismatches.join('\n  ')}`);
    process.exitCode = 1;
  }
}

function mergeRecords(before: SeedIndex['policyRecords'], now: SeedIndex['policyRecords']): SeedIndex['policyRecords'] {
  const rebuilt = new Set(now.map((record) => record.submissionId ?? record.recordId));
  return [...now, ...before.filter((record) => !rebuilt.has(record.submissionId ?? record.recordId))].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

await main();
