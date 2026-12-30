/** New submissions: typed in and uploaded, taken from a sample package, or generated from a random scenario. */
import { LIMITS, type CreateSubmissionResponse, type GenerateRequest } from '../../shared/api';
import type { Message, Person, SubmissionSummary } from '../../shared/domain';
import { addBusinessDays, plural } from '../../shared/format';
import type { SamplePackage } from '../../shared/seed';
import type { Scenario } from '../../synthetic/types';
import { modeForNewDocuments } from './ai-status';
import type { WorkspaceContext } from './context';
import { MAILBOX } from './correspondence';
import { ApiError } from './errors';
import { humanActor } from './events';
import { UNIDENTIFIED_INSURED } from './submissions';
import { NO_ISSUES } from './summary';
import { acceptFiles, assertRoomFor, storeEmail, storeFiles, type IncomingFile } from './uploads';

const RESPONSE_DUE_BUSINESS_DAYS = 2;
const PREVIEW_LENGTH = 160;

export interface NewSubmission {
  /** Given only when history is replayed to build the seed. Otherwise the next free number is used. */
  id?: string;
  email: { fromName: string; fromEmail: string; company: string; subject: string; body: string };
  files: IncomingFile[];
  analyze: boolean;
  /** Kept for generated submissions only, to build the broker's reply. The agents never see it. */
  scenario?: Scenario;
  mode?: 'auto' | 'live';
}

export async function receiveSubmission(workspace: WorkspaceContext, person: Person, { id: givenId, email, files, analyze, scenario, mode: requestedMode }: NewSubmission): Promise<CreateSubmissionResponse> {
  assertRoom(workspace);
  assertRoomFor(workspace, [], files);
  const { accepted, rejected } = await acceptFiles(workspace.modules, files);
  const received = workspace.now();
  const at = received.toISOString();
  const letter = { from: `${email.fromName} <${email.fromEmail}>`, to: MAILBOX, subject: email.subject, body: email.body, at };
  const parsed = await workspace.modules.documents.parseEmail(letter);
  const mode = requestedMode ?? await modeForNewDocuments(workspace);

  // From here on nothing waits, so two submissions that arrive together cannot be given the same number.
  assertRoom(workspace);
  const id = givenId ?? nextSubmissionId(workspace.submissions.list());
  const summary: SubmissionSummary = {
    id,
    insured: UNIDENTIFIED_INSURED,
    industry: null,
    headquarters: null,
    broker: { company: email.company, contact: email.fromName, email: email.fromEmail },
    subject: email.subject,
    preview: email.body.replace(/\s+/g, ' ').trim().slice(0, PREVIEW_LENGTH),
    receivedAt: at,
    dueAt: addBusinessDays(received, RESPONSE_DUE_BUSINESS_DAYS).toISOString(),
    firstResponseAt: null,
    decidedAt: null,
    status: 'received',
    coverageLines: [],
    effectiveDate: null,
    tiv: null,
    locationCount: null,
    states: [],
    assistantId: person.role === 'assistant' ? person.id : null,
    underwriterId: person.role === 'underwriter' || person.role === 'senior_underwriter' ? person.id : null,
    attachmentCount: accepted.length,
    issues: NO_ISSUES,
    issueCodes: [],
    suggestion: null,
    requiredAuthority: null,
    decision: null,
    overridden: false,
    duplicateIds: [],
    origin: 'live',
    touched: false,
    analysisVersion: 0,
    guideVersion: null,
    version: 0,
    updatedAt: at,
    featured: null,
  };
  const submission = workspace.submissions.create(summary, humanActor(person), (file) => {
    const messageId = `msg-${id}-1`;
    const message: Message = { id: messageId, submissionId: id, direction: 'inbound', status: 'received', ...letter, documentIds: [], simulated: true };
    file.record({ type: 'submission.received', summary: `Submission received from ${email.company} with ${plural(accepted.length, 'attachment')}.`, data: { broker: email.company, attachments: accepted.length } });
    const documents = [storeEmail(file, message, { parsed, filename: `Email from ${email.fromName}` }, 'original'), ...storeFiles(workspace, file, accepted, { source: 'original', messageId })];
    file.put('message', messageId, { ...message, documentIds: documents.map((document) => document.id) });
    for (const { filename, reason } of rejected) file.record({ type: 'document.rejected', summary: `${filename} was not accepted. ${reason}`, data: { filename, reason } });
    if (scenario) file.put('scenario', scenario.id, scenario);
    if (analyze) workspace.runs.enqueue(file, { trigger: 'initial', triggerDetail: 'First preparation after receipt.', mode });
  });
  return { submission, rejectedFiles: rejected };
}

function assertRoom(workspace: WorkspaceContext): void {
  const live = workspace.submissions.list().filter((submission) => submission.origin === 'live').length;
  if (live >= LIMITS.maxLiveSubmissions) {
    throw new ApiError('conflict', `This demo workspace holds up to ${LIMITS.maxLiveSubmissions} new submissions. Reset it to start again.`);
  }
}

/** Continues after the highest number in use. */
function nextSubmissionId(existing: SubmissionSummary[]): string {
  const highest = Math.max(0, ...existing.map((submission) => Number(/^SUB-(\d+)$/.exec(submission.id)?.[1] ?? 0)));
  return `SUB-${highest + 1}`;
}

export const samplePackages = (workspace: WorkspaceContext): Promise<SamplePackage[]> => workspace.assets.json<SamplePackage[]>('/samples/index.json');

export async function receiveSample(workspace: WorkspaceContext, person: Person, sampleId: string, analyze: boolean): Promise<CreateSubmissionResponse> {
  const sample = (await samplePackages(workspace)).find((candidate) => candidate.id === sampleId);
  if (!sample) throw new ApiError('not_found', 'This sample is no longer available. Reload the page and choose another one.');
  const { assets } = workspace;
  const files = await Promise.all(sample.files.map(async ({ filename, mime, url, ocrUrl }): Promise<IncomingFile> => ({
    filename, mime, url, bytes: await assets.bytes(url), ocr: ocrUrl ? await assets.json(ocrUrl) : undefined,
  })));
  const { from, fromName, company, subject, body } = sample.email;
  return receiveSubmission(workspace, person, { email: { fromName, fromEmail: from, company, subject, body }, files, analyze, scenario: sample.scenario, mode: 'auto' });
}

export async function generateSubmission(workspace: WorkspaceContext, person: Person, { template, analyze }: GenerateRequest): Promise<CreateSubmissionResponse> {
  const { synthetic } = workspace.modules;
  const scenario = await synthetic.scenario(template === 'random' ? null : template);
  const { email, files } = await synthetic.submission(scenario);
  return receiveSubmission(workspace, person, {
    email: { fromName: email.fromName, fromEmail: email.from, company: email.company, subject: email.subject, body: email.body },
    files: files.map(({ filename, mime, bytes }) => ({ filename, mime, bytes })),
    analyze,
    scenario,
  });
}
