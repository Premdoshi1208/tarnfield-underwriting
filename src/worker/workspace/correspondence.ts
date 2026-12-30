/** Simulated correspondence with the broker: drafts, approved requests and replies. Nothing is ever sent. */
import type { BrokerDraftRequest, BrokerReplyPreview } from '../../shared/api';
import type { Analysis, Message, Person, SubmissionStatus } from '../../shared/domain';
import { addBusinessDays, plural } from '../../shared/format';
import { canTransition } from '../../shared/workflow';
import { modeForNewDocuments } from './ai-status';
import { hashOf } from './canonical';
import type { WorkspaceContext } from './context';
import { workingDraft } from './detail';
import { ApiError } from './errors';
import { humanActor } from './events';
import { newId } from './ids';
import { assertChangeable, preparedReplyId, type SubmissionFile } from './submissions';
import { openIssues, preparedStatus } from './summary';
import { closeTasks, openTask } from './tasks';
import { acceptAllFiles, storeEmail, storeFiles, type IncomingFile } from './uploads';

export const MAILBOX = 'submissions@tarnfield.example';
const REPLY_EXPECTED_WITHIN_BUSINESS_DAYS = 2;

type Letter = Pick<BrokerDraftRequest, 'subject' | 'body'>;

const sameLetter = (a: Letter, b: Letter) => a.subject.trim() === b.subject.trim() && a.body.trim() === b.body.trim();

/** The address the broker wrote to is the one that answers. */
const mailbox = (file: SubmissionFile): string => file.messages().find((message) => message.direction === 'inbound')?.to ?? MAILBOX;

/**
 * A letter asks for what one version of the analysis found missing. When a newer version or a
 * colleague's draft has taken its place, the person has to see that one first.
 */
function assertCurrentLetter(file: SubmissionFile, saved: Message | null, { analysisVersion, draftSavedAt }: BrokerDraftRequest): void {
  const current = file.latestAnalysis()?.version ?? 0;
  if (analysisVersion !== current) {
    throw new ApiError('stale_analysis', `Version ${current} has a newer letter, because the open items changed. Load it before you go on.`);
  }
  if (draftSavedAt !== (saved?.at ?? null)) throw new ApiError('conflict', 'A colleague changed this letter while you were writing. Load their version before you go on.');
}

export async function saveDraft(workspace: WorkspaceContext, person: Person, id: string, request: BrokerDraftRequest): Promise<void> {
  const letter: Letter = { subject: request.subject, body: request.body };
  await workspace.submissions.edit(id, humanActor(person), (file) => {
    assertChangeable(file.summary);
    const analysis = file.latestAnalysis();
    const saved = workingDraft(file);
    assertCurrentLetter(file, saved, request);
    const draft: Message = {
      ...outbound(file, saved?.id ?? newId('msg'), letter),
      status: 'draft',
      generatedBy: 'human',
      model: null,
      issueIds: saved?.issueIds ?? analysis?.brokerDraft?.issueIds ?? [],
    };
    file.put('message', draft.id, draft);
    file.record({ type: 'broker.draft_edited', summary: `${person.name} edited the request to the broker.`, data: { messageId: draft.id, analysisVersion: analysis?.version ?? null, contentHash: hashOf(letter) } });
  });
}

/** Records the request as sent, under the name of the person who approved it. */
export async function approveRequest(workspace: WorkspaceContext, person: Person, id: string, request: BrokerDraftRequest): Promise<void> {
  const letter: Letter = { subject: request.subject, body: request.body };
  await workspace.submissions.edit(id, humanActor(person), (file) => {
    const { summary } = file;
    assertChangeable(summary);
    if (summary.status === 'received') throw new ApiError('invalid_transition', `${id} has not been prepared yet. Prepare it first, so that the request covers everything that is missing.`);
    if (summary.status === 'referred') throw new ApiError('invalid_transition', `${id} is with a senior underwriter, who can request information from the Decision tab.`);
    if (summary.status === 'awaiting_broker') throw new ApiError('invalid_transition', `A request for ${id} is already waiting for an answer. Record the reply first.`);

    const generated = file.latestAnalysis()?.brokerDraft ?? null;
    const saved = workingDraft(file);
    assertCurrentLetter(file, saved, request);
    const asGenerated = generated !== null && sameLetter(generated, letter);
    const message: Message = {
      ...outbound(file, saved?.id ?? newId('msg'), letter),
      status: 'approved',
      approvedBy: person.id,
      approvedByName: person.name,
      generatedBy: asGenerated ? generated.generatedBy : 'human',
      model: asGenerated ? generated.model : null,
      issueIds: saved?.issueIds ?? generated?.issueIds ?? [],
    };
    file.put('message', message.id, message);
    file.update({ firstResponseAt: summary.firstResponseAt ?? file.at });
    file.record({
      type: 'broker.request_approved',
      summary: `${person.name} approved a request to ${summary.broker.company}. It is recorded as sent.`,
      data: { messageId: message.id, issueIds: message.issueIds, writtenBy: asGenerated ? 'model' : 'person', contentHash: hashOf(letter) },
    });
    file.moveTo(...(canTransition(summary.status, 'awaiting_broker') ? [] : (['needs_info'] as const)), 'awaiting_broker');
    closeTasks(file, ['broker_followup'], 'The request was approved.');
    openTask(file, {
      type: 'broker_followup',
      title: `Follow up with ${summary.broker.company}`,
      detail: `Check that ${summary.broker.contact} has answered the information request.`,
      assigneeId: summary.assistantId ?? (person.role === 'assistant' ? person.id : null),
      assigneeRole: 'assistant',
      dueAt: addBusinessDays(new Date(file.at), REPLY_EXPECTED_WITHIN_BUSINESS_DAYS).toISOString(),
    });
  });
}

function outbound(file: SubmissionFile & { at: string }, id: string, { subject, body }: Letter): Omit<Message, 'status'> {
  const { broker, id: submissionId } = file.summary;
  return { id, submissionId, direction: 'outbound', from: mailbox(file), to: `${broker.contact} <${broker.email}>`, subject, body, at: file.at, documentIds: [], simulated: true };
}

/** The last approved request, as long as the broker has not written since. */
export function unansweredRequest(file: SubmissionFile): Message | null {
  const last = file.messages().findLast((message) => message.status !== 'draft');
  return last?.direction === 'outbound' ? last : null;
}

/**
 * Preparation does not undo what people have started, also when it fails. A referral stays with
 * the senior, and a request that still covers everything open keeps waiting for its answer.
 */
export function statusAfterPreparation(file: SubmissionFile, analysis: Analysis | null): SubmissionStatus[] {
  const prepared = analysis ? preparedStatus(analysis) : 'failed';
  if (file.tasks().some((task) => task.type === 'referral' && task.status === 'open')) return [prepared, 'referred'];
  const request = unansweredRequest(file);
  if (prepared === 'failed' || !request) return [prepared];
  const asked = request.issueIds ?? [];
  const open = openIssues(analysis).filter((issue) => issue.brokerAsk !== null);
  // A question in a person's own words belongs to no listed item, so only the answer settles it.
  const isUnsettled = open.length > 0 || prepared === 'needs_info' || asked.length === 0;
  return isUnsettled && open.every((issue) => asked.includes(issue.id)) ? ['needs_info', 'awaiting_broker'] : [prepared];
}

// ---------------------------------------------------------------------------
// Replies
// ---------------------------------------------------------------------------

interface PreparedReply {
  from: string;
  subject: string;
  body: string;
  files: Array<{ filename: string; mime: string; bytes: number; url: string; load(): Promise<IncomingFile> }>;
}

/** The answer written for this scenario: from the seed, or built from the scenario of a generated submission. */
async function preparedReply(workspace: WorkspaceContext, file: SubmissionFile): Promise<PreparedReply | null> {
  if (!file.hasPreparedReply()) return null;
  const { assets, modules } = workspace;
  const seeded = file.seed?.reply;
  if (seeded) {
    return {
      ...seeded,
      files: seeded.files.map((item) => ({
        ...item,
        load: async () => ({ filename: item.filename, mime: item.mime, bytes: await assets.bytes(item.url), url: item.url, ocr: item.ocrUrl ? await assets.json(item.ocrUrl) : undefined }),
      })),
    };
  }
  const scenario = file.scenario();
  const built = scenario && (await modules.synthetic.reply(scenario));
  if (!built) return null;
  const { email, files } = built;
  return {
    from: `${email.fromName} <${email.from}>`,
    subject: email.subject,
    body: email.body,
    files: files.map(({ filename, mime, bytes }) => ({
      filename, mime, bytes: bytes.length, url: `/api/submissions/${file.summary.id}/broker-reply/files/${encodeURIComponent(filename)}`, load: async () => ({ filename, mime, bytes }),
    })),
  };
}

export async function replyPreview(workspace: WorkspaceContext, id: string): Promise<BrokerReplyPreview> {
  const reply = await preparedReply(workspace, await workspace.submissions.open(id));
  if (!reply) return { available: false, from: '', subject: '', body: '', files: [] };
  return { available: true, from: reply.from, subject: reply.subject, body: reply.body, files: reply.files.map(({ filename, bytes, url }) => ({ filename, bytes, url })) };
}

/** An attachment of a generated reply, before it is delivered. Seeded ones are static files. */
export async function replyFile(workspace: WorkspaceContext, id: string, filename: string): Promise<IncomingFile> {
  const reply = await preparedReply(workspace, await workspace.submissions.open(id));
  const file = reply?.files.find((item) => item.filename === filename);
  if (!file) throw new ApiError('not_found', 'This attachment is no longer available. It may have been delivered already.');
  return file.load();
}

export interface IncomingReply {
  body: string;
  includePrepared: boolean;
  files: IncomingFile[];
}

/** Records the broker's answer with its attachments and prepares the submission again. */
export async function receiveReply(workspace: WorkspaceContext, person: Person, id: string, reply: IncomingReply): Promise<void> {
  const before = await workspace.submissions.open(id);
  assertAwaitingReply(before);
  const { broker } = before.summary;
  const prepared = reply.includePrepared ? await preparedReply(workspace, before) : null;
  const incoming = [...(prepared ? await Promise.all(prepared.files.map((file) => file.load())) : []), ...reply.files];
  const files = await acceptAllFiles(workspace, before, incoming);
  const letter = {
    from: prepared?.from ?? `${broker.contact} <${broker.email}>`,
    to: mailbox(before),
    subject: prepared?.subject ?? `Re: ${before.summary.subject}`,
    body: reply.body,
    at: workspace.now().toISOString(),
  };
  const email = { parsed: await workspace.modules.documents.parseEmail(letter), filename: `Reply from ${broker.contact}` };
  const mode = prepared && reply.files.length === 0 ? 'auto' : await modeForNewDocuments(workspace);

  await workspace.submissions.edit(id, humanActor(person), (file) => {
    assertAwaitingReply(file);
    const messageId = prepared ? preparedReplyId(id) : newId('msg');
    if (file.messages().some((message) => message.id === messageId)) throw new ApiError('conflict', 'This reply was already received. Write your own to send another one.');
    const message: Message = { id: messageId, submissionId: id, direction: 'inbound', status: 'received', ...letter, documentIds: [], simulated: true };
    file.record({ type: 'broker.reply_received', summary: `${broker.company} replied with ${plural(files.length, 'attachment')}.`, data: { messageId, prepared: prepared !== null, attachments: files.length } });
    const documents = [storeEmail(file, message, email, 'broker_reply'), ...storeFiles(workspace, file, files, { source: 'broker_reply', messageId })];
    file.put('message', messageId, { ...message, documentIds: documents.map((document) => document.id) });
    file.update({ attachmentCount: file.summary.attachmentCount + files.length });
    closeTasks(file, ['broker_followup'], 'The broker replied.');
    workspace.runs.enqueue(file, { trigger: 'new_documents', triggerDetail: `Reply from ${broker.company} with ${plural(files.length, 'attachment')}.`, mode });
  });
}

function assertAwaitingReply(file: SubmissionFile): void {
  assertChangeable(file.summary);
  if (!unansweredRequest(file)) throw new ApiError('invalid_transition', `Nothing has been asked of the broker for ${file.summary.id}. Approve a request first.`);
}

/** Adds documents that reached the team some other way and prepares the submission again. */
export async function addDocuments(workspace: WorkspaceContext, person: Person, id: string, incoming: IncomingFile[]): Promise<void> {
  if (incoming.length === 0) throw new ApiError('invalid_request', 'Attach at least one document.', { files: 'Attach at least one document.' });
  const before = await workspace.submissions.open(id);
  assertChangeable(before.summary);
  const files = await acceptAllFiles(workspace, before, incoming);
  const mode = await modeForNewDocuments(workspace);
  await workspace.submissions.edit(id, humanActor(person), (file) => {
    assertChangeable(file.summary);
    storeFiles(workspace, file, files, { source: 'upload', messageId: null });
    file.update({ attachmentCount: file.summary.attachmentCount + files.length });
    workspace.runs.enqueue(file, { trigger: 'new_documents', triggerDetail: `${plural(files.length, 'document')} added by ${person.name}.`, mode });
  });
}
