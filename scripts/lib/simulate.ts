/**
 * Replays the history of fictional submissions through the real application.
 *
 * Every step a person or an agent took is performed by the same code that
 * serves the live workspace: files are parsed, the agents run, requests are
 * approved and decisions pass the same checks. Only the clock is set by hand.
 */
import type { Person, SubmissionStatus } from '../../src/shared/domain';
import { personById } from '../../src/shared/people';
import type { SeedCase, SeedEvent, SeedIndex, SeedReply } from '../../src/shared/seed';
import { isDecided } from '../../src/shared/workflow';
import { buildPackage, buildReply } from '../../src/synthetic';
import { addBusinessHours, receivedAt } from '../../src/synthetic/scenarios/timeline';
import type { GeneratedPackage, Scenario, ScenarioHistory } from '../../src/synthetic/types';
import { addNote, assign, prepare } from '../../src/worker/workspace/casework';
import { createWorkspace, type WorkspaceContext } from '../../src/worker/workspace/context';
import { approveRequest, receiveReply } from '../../src/worker/workspace/correspondence';
import { decide } from '../../src/worker/workspace/decisions';
import { submissionDetail } from '../../src/worker/workspace/detail';
import { humanActor, SYSTEM_ACTOR } from '../../src/worker/workspace/events';
import { receiveSubmission } from '../../src/worker/workspace/intake';
import type { Modules } from '../../src/worker/workspace/modules';
import { policyPreview, syncPolicy } from '../../src/worker/workspace/policy';
import type { PolicySystemPort } from '../../src/worker/workspace/policy';
import { ask } from '../../src/worker/workspace/questions';
import { openIssues } from '../../src/worker/workspace/summary';
import { diskAssets, memoryDatabase, SettableClock } from './node-platform';
import { publishFiles, publishReply, type PublishedFile } from './packages';

const MINUTE = 60_000;
const FAR_AHEAD = new Date('2999-01-01T00:00:00Z');

/** The moment the history ends: a Wednesday, 5 pm in New York. Workspaces move it to the day they are created. */
export const ANCHOR = new Date('2026-12-30T22:00:00.000Z');

/** The same risk sent by two brokers. The first file is prepared again once the second one has arrived. */
export const DUPLICATES = ['SUB-10465', 'SUB-10484'];

/** What a simulated workspace starts from: nothing. */
export const EMPTY_INDEX: SeedIndex = { schema: 1, generatedAt: '', anchor: ANCHOR.toISOString(), summaries: [], policyRecords: [], eventCounts: {}, baselineWeekly: [], models: {} };

export interface Material {
  scenario: Scenario;
  email: GeneratedPackage['email'];
  files: PublishedFile[];
  reply: SeedReply | null;
}

/** Writes the documents of a submission, and of the reply that is waiting for it, to the place the app serves them from. */
export async function publishMaterial(scenario: Scenario): Promise<Material> {
  const folder = `/seed/files/${scenario.ref}`;
  const [original, reply] = await Promise.all([buildPackage(scenario), buildReply(scenario)]);
  return { scenario, email: original.email, files: await publishFiles(folder, original.files), reply: reply && (await publishReply(`${folder}/reply`, reply)) };
}

/** The app reads new documents with live calls while the allowance is large. Here only the chosen mode decides. */
function allowing(modules: Modules, mode: 'live' | 'auto'): Modules {
  const { limits } = modules.ai;
  const nothingLeft = { workspace: limits.workspace, global: limits.global };
  return { ...modules, ai: { ...modules.ai, usage: async () => (mode === 'live' ? { workspace: 0, global: 0 } : nothingLeft) } };
}

export interface SimulationOptions {
  /** The moment the history ends. */
  anchor: Date;
  modules: Modules;
  policySystem: PolicySystemPort;
  index: SeedIndex;
  mode: 'live' | 'auto';
  log(line: string): void;
}

interface Step {
  at: Date;
  what: string;
  act(): Promise<unknown>;
}

export class Simulation {
  readonly clock = new SettableClock();
  private workspace!: WorkspaceContext;

  private constructor(private readonly materials: Material[], private readonly options: SimulationOptions) {}

  /** Submissions that must know about each other, such as duplicates, belong in one simulation. */
  static async run(materials: Material[], options: SimulationOptions): Promise<Simulation> {
    const simulation = new Simulation(materials, options);
    await simulation.start();
    const steps = materials.flatMap((material) => simulation.stepsFor(material)).sort((a, b) => a.at.getTime() - b.at.getTime());
    for (const step of steps) await simulation.perform(step);
    return simulation;
  }

  private async start(): Promise<void> {
    const { modules, policySystem, index, anchor } = this.options;
    this.clock.set(new Date(anchor.getTime() - 60 * 86_400_000));
    this.workspace = await createWorkspace({
      sql: memoryDatabase(), assets: diskAssets(index), modules: allowing(modules, this.options.mode), policySystem, publicId: 'seed', now: this.clock.now, send: () => undefined, wake: () => undefined,
    });
  }

  private async perform({ at, what, act }: Step): Promise<void> {
    this.clock.advanceTo(at);
    const started = performance.now();
    try {
      await act();
      await this.workspace.runs.drain(FAR_AHEAD);
    } catch (error) {
      throw new Error(`${this.materials.map((m) => m.scenario.ref).join('+')}: could not ${what}. ${(error as Error).message}`, { cause: error });
    }
    const seconds = (performance.now() - started) / 1000;
    if (seconds > 1) this.options.log(`${what} (${seconds.toFixed(1)} s)`);
  }

  private stepsFor(material: Material): Step[] {
    const { scenario } = material;
    const { history, ref } = scenario;
    const assistant = personById(history.assistantId);
    const underwriter = personById(history.underwriterId);
    const received = receivedAt(history, this.options.anchor);
    const inHours = (hours: number) => addBusinessHours(received, hours);
    const inMinutes = (minutes: number) => new Date(received.getTime() + minutes * MINUTE);
    // Spread out, so that not every file is opened the same number of minutes after it arrived.
    const number = Number(ref.match(/\d+/)?.[0] ?? 0);
    const pickedUp = 9 + ((number * 37) % 88);

    const steps: Step[] = [{ at: received, what: `receive ${ref}`, act: () => this.receive(material, assistant ?? underwriter) }];
    const add = (at: Date, what: string, act: () => Promise<unknown>) => steps.push({ at, what, act });

    if (assistant) add(inMinutes(Math.max(3, pickedUp - 6)), `assign ${ref}`, () => assign(this.workspace, assistant, ref, { assistantId: assistant.id }));
    if (history.status !== 'received') {
      const preparer = assistant ?? underwriter;
      if (!preparer) throw new Error(`${ref} is prepared but nobody is assigned to it.`);
      add(inMinutes(pickedUp), `prepare ${ref}`, () => prepare(this.workspace, preparer, ref, this.options.mode));
      if (underwriter) add(inMinutes(pickedUp + 4), `route ${ref}`, () => assign(this.workspace, preparer, ref, { underwriterId: underwriter.id }));
    }
    if (assistant && history.firstResponseAfterHours !== undefined) {
      add(inHours(history.firstResponseAfterHours), `answer ${ref}`, () => this.workspace.submissions.edit(ref, humanActor(assistant), (file) => file.update({ firstResponseAt: file.at })));
    }
    for (const note of history.notes ?? []) add(inHours(note.afterHours), `annotate ${ref}`, () => addNote(this.workspace, required(note.by), ref, note.text));
    if (history.brokerRequestApprovedAfterHours !== undefined) {
      add(inHours(history.brokerRequestApprovedAfterHours), `ask the broker about ${ref}`, () => this.approve(ref, assistant ?? underwriter!));
    }
    for (const decision of [...(history.priorDecisions ?? []), ...(history.decision ? [history.decision] : [])]) {
      add(inHours(decision.afterHours), `decide ${ref}`, () => this.decide(ref, decision));
    }
    return steps;
  }

  private async receive({ scenario, email, files }: Material, actor: Person | null): Promise<void> {
    const { submission, rejectedFiles } = await receiveSubmission(this.workspace, actor ?? required('priya.raman'), {
      id: scenario.ref,
      email: { fromName: email.fromName, fromEmail: email.from, company: email.company, subject: email.subject, body: email.body },
      files: files.map(({ filename, mime, bytes, url, ocr }) => ({ filename, mime, bytes, url, ocr })),
      analyze: false,
    });
    if (submission.id !== scenario.ref || rejectedFiles.length > 0) throw new Error(`Received as ${submission.id}, rejected: ${rejectedFiles.map((f) => `${f.filename} (${f.reason})`).join(', ') || 'nothing'}.`);
    await this.workspace.submissions.edit(scenario.ref, SYSTEM_ACTOR, (file) => file.update({ assistantId: null, underwriterId: null, featured: scenario.featured ?? null }));
  }

  private async approve(ref: string, person: Person): Promise<void> {
    const file = await this.workspace.submissions.open(ref);
    const analysis = file.latestAnalysis();
    const material = this.materials.find((m) => m.scenario.ref === ref);
    const draft = analysis?.brokerDraft ?? { subject: `Re: ${material?.scenario.email.subject ?? ref}`, body: material?.scenario.history.decision?.reason ?? 'Please send the updated documents.' };
    await approveRequest(this.workspace, person, ref, { subject: draft.subject, body: draft.body, analysisVersion: analysis?.version ?? 1, draftSavedAt: null });
  }

  private async decide(ref: string, { type, by, reason, overrideReason, ...rest }: NonNullable<ScenarioHistory['decision']>): Promise<void> {
    const file = await this.workspace.submissions.open(ref);
    const analysis = file.latestAnalysis();
    await decide(this.workspace, required(by), ref, {
      type,
      reason,
      overrideReason,
      conditions: rest.conditions ?? [],
      acknowledgedIssueIds: openIssues(analysis).map((issue) => issue.id),
      analysisVersion: analysis?.version ?? 1,
      submissionVersion: file.summary.version,
      confirmed: true,
    }, `seed-${ref}-${type}-${by}`);
  }

  /** Delivers the prepared reply, for the evaluation. The seed leaves this step to the visitor. */
  async answer(ref: string): Promise<void> {
    const file = await this.workspace.submissions.open(ref);
    const person = required(file.summary.assistantId ?? 'priya.raman');
    const material = this.materials.find((m) => m.scenario.ref === ref);
    if (!material?.reply) throw new Error(`${ref} has no prepared reply.`);
    const { reply } = material;
    const assets = diskAssets(this.options.index);
    if (file.summary.status !== 'awaiting_broker') await this.perform({ at: this.clock.now(), what: `ask the broker about ${ref}`, act: () => this.approve(ref, person) });
    await this.perform({
      at: this.clock.now(),
      what: `receive the reply for ${ref}`,
      act: async () => receiveReply(this.workspace, person, ref, {
        body: reply.body,
        includePrepared: false,
        files: await Promise.all(reply.files.map(async ({ filename, mime, url, ocrUrl }) => ({ filename, mime, url, bytes: await assets.bytes(url), ocr: ocrUrl ? await assets.json(ocrUrl) : undefined }))),
      }),
    });
  }

  ask(ref: string, person: Person, question: string) {
    return ask(this.workspace, person, ref, question);
  }

  /** Prepares a submission again, for example after its duplicate has arrived. */
  rerun(ref: string, at: Date): Promise<void> {
    return this.perform({ at, what: `prepare ${ref} again`, act: async () => prepare(this.workspace, required((await this.workspace.submissions.open(ref)).summary.assistantId ?? 'priya.raman'), ref, this.options.mode) });
  }

  /** Sends a decided submission to the policy system, as the assistant would shortly after the decision. */
  async sync(ref: string): Promise<void> {
    const { summary } = await this.workspace.submissions.open(ref);
    if (!isDecided(summary.status) || !summary.decidedAt) return;
    const person = required(summary.assistantId ?? 'priya.raman');
    await this.perform({
      at: new Date(Date.parse(summary.decidedAt) + 11 * MINUTE),
      what: `send ${ref} to the policy system`,
      act: async () => syncPolicy(this.workspace, person, ref, (await this.workspace.submissions.open(ref)).summary.version, (await policyPreview(this.workspace, person, ref)).idempotencyKey),
    });
  }

  async status(ref: string): Promise<SubmissionStatus> {
    return (await this.workspace.submissions.open(ref)).summary.status;
  }

  async detail(ref: string) {
    const file = await this.workspace.submissions.open(ref);
    return { ...submissionDetail(this.workspace, file, required('priya.raman')), analyses: file.analyses(), runs: file.runs(), parsed: (id: string) => file.parsedDocument(id) };
  }

  async export(ref: string): Promise<SeedCase> {
    const file = await this.workspace.submissions.open(ref);
    const reply = this.materials.find((material) => material.scenario.ref === ref)?.reply ?? null;
    const documents = file.documents();
    return {
      summary: { ...file.summary, origin: 'seed', touched: false },
      messages: file.messages(),
      documents,
      parsed: Object.fromEntries(documents.map((document) => [document.id, file.parsedDocument(document.id)!])),
      analyses: file.analyses(),
      runs: file.runs(),
      corrections: file.corrections(),
      decisions: file.decisions(),
      tasks: file.tasks(),
      notes: file.notes(),
      policyAttempts: file.policyAttempts(),
      events: this.workspace.events.live(ref).map((event, position) => seedEvent(event, `evt-${ref}-${position + 1}`)),
      reply,
    };
  }
}

function required(id: string): Person {
  const person = personById(id);
  if (!person) throw new Error(`There is nobody called ${id}.`);
  return person;
}

/** What arrives by email is received by the system, not by the person whose session the simulation borrows. */
function seedEvent({ seq: _seq, prevHash: _prevHash, hash: _hash, origin: _origin, ...event }: Parameters<typeof JSON.stringify>[0] & Record<string, unknown>, id: string): SeedEvent {
  const arrived = event.type === 'submission.received' || event.type === 'document.received';
  return { ...(event as unknown as SeedEvent), id, ...(arrived ? { actor: SYSTEM_ACTOR } : {}) };
}
