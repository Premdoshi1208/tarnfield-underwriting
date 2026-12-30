/** The workspace's side of the policy administration system: preview, approval, sending and retrying. */
import type { DemoState, PolicyPreviewResponse, PolicyStatusResponse, PolicySyncResponse } from '../../shared/api';
import type { Analysis, Person, PolicyRecord, PolicySyncAttempt, SubmissionDetail } from '../../shared/domain';
import type { WorkspaceContext } from './context';
import { submissionDetail } from './detail';
import { ApiError } from './errors';
import { humanActor, SYSTEM_ACTOR } from './events';
import { policyIdempotencyKey, PolicyClient, PolicySystemError, type PolicySyncResult, type PolicyTransport } from './policy-client';
import type { StateStore } from './state';
import type { SubmissionEditor } from './submissions';

type FailureMode = DemoState['policyOutage'];

/** The simulated system as the workspace sees it: HTTP for the integration, and controls that only the demo uses. */
export interface PolicySystemPort extends PolicyTransport {
  /** Replaces everything it holds with these records. */
  reset(records: PolicyRecord[]): Promise<unknown>;
  failureMode(): Promise<FailureMode>;
  setFailureMode(mode: FailureMode): Promise<unknown>;
}

export class PolicyDesk {
  readonly client: PolicyClient;
  private prepared: Promise<unknown> | null = null;

  constructor(private readonly system: PolicySystemPort, private readonly records: PolicyRecord[], private readonly state: StateStore, now: () => Date) {
    this.client = new PolicyClient({
      fetch: async (url, init) => {
        await this.prepare();
        return system.fetch(url, init);
      },
    }, { now });
  }

  /** "Fail the next request" switches itself off inside the policy system, so only that mode has to be asked for. */
  async failureMode(): Promise<FailureMode> {
    const known = this.state.value.demo.policyOutage;
    if (known !== 'next_request') return known;
    const mode = await this.system.failureMode();
    if (mode !== known) this.state.update({ demo: { ...this.state.value.demo, policyOutage: mode } });
    return mode;
  }

  async setFailureMode(mode: FailureMode): Promise<void> {
    await this.prepare();
    await this.system.setFailureMode(mode);
    this.state.update({ demo: { ...this.state.value.demo, policyOutage: mode } });
  }

  /** The first use in each generation loads the existing book of business and clears what an earlier generation left behind. */
  private prepare(): Promise<unknown> {
    if (this.state.value.policySystemUsed) return Promise.resolve();
    this.prepared ??= this.system.reset(this.records)
      .then(() => this.state.update({ policySystemUsed: true }))
      .finally(() => { this.prepared = null; });
    return this.prepared;
  }
}

/** Exactly what would be sent, with the records that already exist for this insured. Nothing is written. */
export async function policyPreview(workspace: WorkspaceContext, person: Person, id: string): Promise<PolicyPreviewResponse> {
  const detail = await preparedDetail(workspace, person, id);
  const payload = workspace.policy.client.buildPayload(detail);
  return { payload, matches: await existingRecords(workspace, detail, payload.INSD_NM), state: detail.policySync, idempotencyKey: policyIdempotencyKey(payload) };
}

async function existingRecords(workspace: WorkspaceContext, detail: PreparedDetail, insured: string): Promise<PolicyRecord[]> {
  const { client } = workspace.policy;
  const address = detail.analysis.facts.find((fact) => fact.key === 'mailing_address')?.value;
  try {
    const matches = await client.lookup(insured, typeof address === 'string' ? address : null);
    const records = matches.length === 0 ? [] : await client.records();
    return matches.flatMap((match) => records.find((record) => record.recordId === match.recordId && record.submissionId !== detail.summary.id) ?? []);
  } catch (error) {
    if (!(error instanceof PolicySystemError)) throw error;
    // The system is down, but preparation already looked these up while it was not.
    const found = new Set(detail.analysis.policyMatches.map((match) => match.recordId));
    return workspace.seeds.index.policyRecords.filter((record) => found.has(record.recordId));
  }
}

/** Sends the record a person has just read and approved. The key comes from the preview and stands for its exact content. */
export async function syncPolicy(workspace: WorkspaceContext, person: Person, id: string, submissionVersion: number, idempotencyKey: string): Promise<PolicySyncResponse> {
  const detail = await preparedDetail(workspace, person, id);
  const approved = policyIdempotencyKey(workspace.policy.client.buildPayload(detail)) === idempotencyKey;
  if (detail.summary.version !== submissionVersion || !approved) {
    throw new ApiError('conflict', `${id} changed after you opened this record. Read the updated fields, then approve them.`);
  }
  await workspace.submissions.edit(id, humanActor(person), (file) =>
    file.record({ type: 'policy.sync_requested', summary: `${person.name} approved sending ${id} to the policy system.`, data: { idempotencyKey, submissionVersion } }));
  const result = await workspace.policy.client.sync(detail, { idempotencyKey, approvedBy: person.id });
  return settle(workspace, person, id, result);
}

/** Repeats the last failed request, unchanged and with its original key. */
export async function retryPolicy(workspace: WorkspaceContext, person: Person, id: string): Promise<PolicySyncResponse> {
  const submission = await workspace.submissions.open(id);
  const last = submission.policyAttempts().at(-1);
  if (last?.outcome !== 'failure') throw new ApiError('invalid_request', `${id} has no failed request to send again.`);
  const detail = submissionDetail(workspace, submission, person);
  if (!last.idempotencyKey.startsWith(policyIdempotencyKey(workspace.policy.client.buildPayload(detail)))) {
    throw new ApiError('conflict', `${id} changed after that request failed. Open the submission, read the updated fields and approve them.`);
  }
  await workspace.submissions.edit(id, humanActor(person), (file) =>
    file.record({ type: 'policy.sync_requested', summary: `${person.name} sent the failed request for ${id} again.`, data: { idempotencyKey: last.idempotencyKey, retryOf: last.id } }));
  const result = await workspace.policy.client.retry(last, detail.policySync);
  return settle(workspace, person, id, result);
}

async function settle(workspace: WorkspaceContext, person: Person, id: string, { attempts, last }: PolicySyncResult): Promise<PolicySyncResponse> {
  await workspace.submissions.edit(id, SYSTEM_ACTOR, (file) => {
    for (const attempt of attempts) recordAttempt(file, attempt);
  });
  const detail = submissionDetail(workspace, await workspace.submissions.open(id), person);
  return { attempt: last, state: detail.policySync, detail };
}

function recordAttempt(file: SubmissionEditor, attempt: PolicySyncAttempt): void {
  file.put('policy_attempt', attempt.id, attempt);
  file.record({
    type: attempt.outcome === 'failure' ? 'policy.sync_failed' : 'policy.sync_succeeded',
    summary: attempt.message,
    data: { attempt: attempt.attempt, outcome: attempt.outcome, httpStatus: attempt.httpStatus, latencyMs: attempt.latencyMs, idempotencyKey: attempt.idempotencyKey },
  });
}

export async function policyStatus(workspace: WorkspaceContext): Promise<PolicyStatusResponse> {
  const attempts = [...workspace.digest.policyAttempts, ...workspace.submissions.records('policy_attempt')].sort((a, b) => a.at.localeCompare(b.at));
  const { client } = workspace.policy;
  // Without an answer the list is empty, and the connection status next to it says why.
  const records = client.records().catch((error: unknown) => {
    if (error instanceof PolicySystemError) return [];
    throw error;
  });
  return {
    connection: await client.status(attempts.slice(-10)),
    records: await records,
    attempts: attempts.toReversed(),
    demo: { ...workspace.state.value.demo, policyOutage: await workspace.policy.failureMode() },
  };
}

export async function searchPolicies(workspace: WorkspaceContext, name: string): Promise<PolicyRecord[]> {
  try {
    return await workspace.policy.client.search(name);
  } catch (error) {
    if (error instanceof PolicySystemError) throw new ApiError('policy_system_unavailable', `The lookup did not work. ${error.message}`);
    throw error;
  }
}

type PreparedDetail = SubmissionDetail & { analysis: Analysis };

async function preparedDetail(workspace: WorkspaceContext, person: Person, id: string): Promise<PreparedDetail> {
  const detail = submissionDetail(workspace, await workspace.submissions.open(id), person);
  if (!detail.analysis) throw new ApiError('invalid_request', `${id} has not been prepared yet, so there is nothing to send.`);
  return { ...detail, analysis: detail.analysis };
}
