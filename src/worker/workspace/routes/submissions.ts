/** One submission from receipt to decision. Actions answer with the whole submission as it stands afterwards. */
import { Hono } from 'hono';
import { z } from 'zod';
import {
  AcceptIssueRequest, AnalyzeRequest, AskRequest, AssignRequest, BrokerDraftRequest, BrokerReplyInput, BulkRequest, CorrectFactRequest, DecisionRequest, EmailInput,
  GenerateRequest, NoteRequest, PolicySyncRequest, SampleRequest, type AnalysisResponse, type AskResponse, type AuditEventsResponse, type BrokerReplyPreview, type ChangesResponse,
  type CreateSubmissionResponse, type DecisionResponse, type PolicyPreviewResponse, type PolicySyncResponse, type RunResponse, type SubmissionResponse, type SubmissionsResponse,
} from '../../../shared/api';
import { listEvents } from '../audit';
import { addNote, applyToMany, assign, prepare } from '../casework';
import type { WorkspaceContext } from '../context';
import { addDocuments, approveRequest, receiveReply, replyFile, replyPreview, saveDraft } from '../correspondence';
import { acceptIssue, correctFact } from '../corrections';
import { decide } from '../decisions';
import { submissionDetail } from '../detail';
import { ApiError } from '../errors';
import { auditPackage, decisionReport } from '../exports';
import { assertMay, checked, fileResponse, formBody, formPart, idempotencyKey, jsonBody, requires, type Http, type HttpEnv } from '../http';
import { generateSubmission, receiveSample, receiveSubmission } from '../intake';
import { policyPreview, syncPolicy } from '../policy';
import { ask, compareVersions } from '../questions';
import { filesFrom } from '../uploads';
import { markViewed, WALKTHROUGH_SUBMISSION } from '../walkthrough';

const Version = z.coerce.number().int().positive();

const listed = (workspace: WorkspaceContext): SubmissionsResponse => ({ submissions: workspace.submissions.list(), now: workspace.now().toISOString() });

async function detail(c: Http, id: string): Promise<SubmissionResponse> {
  const { workspace } = c.env;
  return submissionDetail(workspace, await workspace.submissions.open(id), c.get('person'));
}

export const submissionRoutes = new Hono<HttpEnv>()
  .get('/', (c) => c.json<SubmissionsResponse>(listed(c.env.workspace)))

  .post('/', requires('submission.create'), async (c) => {
    const form = await formBody(c);
    const submission = { email: formPart(form, 'email', EmailInput), files: await filesFrom(form), analyze: c.req.query('analyze') === '1' };
    return c.json<CreateSubmissionResponse>(await receiveSubmission(c.env.workspace, c.get('person'), submission), 201);
  })

  .post('/generate', requires('submission.create'), async (c) =>
    c.json<CreateSubmissionResponse>(await generateSubmission(c.env.workspace, c.get('person'), await jsonBody(c, GenerateRequest)), 201))

  .post('/sample', requires('submission.create'), async (c) => {
    const { sampleId, analyze } = await jsonBody(c, SampleRequest);
    return c.json<CreateSubmissionResponse>(await receiveSample(c.env.workspace, c.get('person'), sampleId, analyze), 201);
  })

  .post('/bulk', async (c) => {
    const request = await jsonBody(c, BulkRequest);
    assertMay(c.get('person'), request.action.type === 'assign' ? 'submission.assign' : 'submission.analyze');
    await applyToMany(c.env.workspace, c.get('person'), request);
    return c.json<SubmissionsResponse>(listed(c.env.workspace));
  })

  .get('/:id', async (c) => {
    const id = c.req.param('id');
    const submission = await detail(c, id);
    if (id === WALKTHROUGH_SUBMISSION) markViewed(c.env.workspace, 'open');
    return c.json<SubmissionResponse>(submission);
  })

  // Preparation

  .post('/:id/analyze', requires('submission.analyze'), async (c) => {
    const { mode } = await jsonBody(c, AnalyzeRequest);
    return c.json<RunResponse>({ run: await prepare(c.env.workspace, c.get('person'), c.req.param('id'), mode) }, 202);
  })

  .get('/:id/run', async (c) => {
    const { workspace } = c.env;
    return c.json<RunResponse>({ run: workspace.runs.latest(await workspace.submissions.open(c.req.param('id'))) });
  })

  .get('/:id/analysis/:version', async (c) => {
    const id = c.req.param('id');
    const version = checked(Version, c.req.param('version'));
    const file = await c.env.workspace.submissions.open(id);
    const analysis = file.analyses().find((candidate) => candidate.version === version);
    if (!analysis) throw new ApiError('not_found', `${id} has no version ${version}.`);
    return c.json<AnalysisResponse>({ analysis, run: file.runs().find((run) => run.analysisVersion === version) ?? null });
  })

  .get('/:id/changes', async (c) => {
    const { from, to } = checked(z.object({ from: Version, to: Version }), c.req.query());
    return c.json<ChangesResponse>(await compareVersions(c.env.workspace, c.req.param('id'), from, to));
  })

  .post('/:id/documents', requires('submission.analyze'), async (c) => {
    const id = c.req.param('id');
    await addDocuments(c.env.workspace, c.get('person'), id, await filesFrom(await formBody(c)));
    return c.json<SubmissionResponse>(await detail(c, id));
  })

  // Review

  .post('/:id/facts/:factId/correct', requires('fact.correct'), async (c) => {
    const { id, factId } = c.req.param();
    await correctFact(c.env.workspace, c.get('person'), id, factId, await jsonBody(c, CorrectFactRequest));
    return c.json<SubmissionResponse>(await detail(c, id));
  })

  .post('/:id/issues/:issueId/accept', requires('issue.accept'), async (c) => {
    const { id, issueId } = c.req.param();
    await acceptIssue(c.env.workspace, c.get('person'), id, issueId, await jsonBody(c, AcceptIssueRequest));
    return c.json<SubmissionResponse>(await detail(c, id));
  })

  .post('/:id/assign', requires('submission.assign'), async (c) => {
    const id = c.req.param('id');
    await assign(c.env.workspace, c.get('person'), id, await jsonBody(c, AssignRequest));
    return c.json<SubmissionResponse>(await detail(c, id));
  })

  .post('/:id/notes', requires('submission.note'), async (c) => {
    const id = c.req.param('id');
    await addNote(c.env.workspace, c.get('person'), id, (await jsonBody(c, NoteRequest)).text);
    return c.json<SubmissionResponse>(await detail(c, id));
  })

  .post('/:id/ask', async (c) =>
    c.json<AskResponse>(await ask(c.env.workspace, c.get('person'), c.req.param('id'), (await jsonBody(c, AskRequest)).question)))

  // Broker

  .put('/:id/broker-draft', requires('broker.edit'), async (c) => {
    const id = c.req.param('id');
    await saveDraft(c.env.workspace, c.get('person'), id, await jsonBody(c, BrokerDraftRequest));
    return c.json<SubmissionResponse>(await detail(c, id));
  })

  .post('/:id/broker-draft/approve', requires('broker.approve'), async (c) => {
    const id = c.req.param('id');
    await approveRequest(c.env.workspace, c.get('person'), id, await jsonBody(c, BrokerDraftRequest));
    return c.json<SubmissionResponse>(await detail(c, id));
  })

  .get('/:id/broker-reply', async (c) => c.json<BrokerReplyPreview>(await replyPreview(c.env.workspace, c.req.param('id'))))

  .get('/:id/broker-reply/files/:filename', async (c) => {
    const { id, filename } = c.req.param();
    const { mime, bytes } = await replyFile(c.env.workspace, id, filename);
    return fileResponse({ filename, mime, content: bytes }, 'inline');
  })

  .post('/:id/broker-reply', requires('broker.simulate_reply'), async (c) => {
    const id = c.req.param('id');
    const form = await formBody(c);
    await receiveReply(c.env.workspace, c.get('person'), id, { ...formPart(form, 'reply', BrokerReplyInput), files: await filesFrom(form) });
    return c.json<SubmissionResponse>(await detail(c, id));
  })

  // Outcome

  .post('/:id/decision', async (c) => {
    const id = c.req.param('id');
    const { decision, replayed } = await decide(c.env.workspace, c.get('person'), id, await jsonBody(c, DecisionRequest), idempotencyKey(c));
    return c.json<DecisionResponse>({ decision, detail: await detail(c, id), replayed });
  })

  .get('/:id/policy', async (c) => c.json<PolicyPreviewResponse>(await policyPreview(c.env.workspace, c.get('person'), c.req.param('id'))))

  .post('/:id/policy/sync', requires('policy.sync'), async (c) => {
    const { submissionVersion } = await jsonBody(c, PolicySyncRequest);
    return c.json<PolicySyncResponse>(await syncPolicy(c.env.workspace, c.get('person'), c.req.param('id'), submissionVersion, idempotencyKey(c)));
  })

  // Record

  .get('/:id/events', async (c) => {
    const { workspace } = c.env;
    const { id } = workspace.submissions.summary(c.req.param('id'));
    return c.json<AuditEventsResponse>(await listEvents(workspace, { submissionId: id }, { limit: Infinity, offset: 0 }));
  })

  .get('/:id/report.pdf', requires('audit.export'), async (c) => fileResponse(await decisionReport(c.env.workspace, c.get('person'), c.req.param('id'))))
  .get('/:id/audit.json', requires('audit.export'), async (c) => fileResponse(await auditPackage(c.env.workspace, c.get('person'), c.req.param('id'))));
