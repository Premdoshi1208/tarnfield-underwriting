/** Files that people take out of the workspace. Each one is recorded with a fingerprint of its content. */
import type { Person } from '../../shared/domain';
import { allDecisions, auditTrail, verifyTrail } from './audit';
import { sha256 } from './canonical';
import type { WorkspaceContext } from './context';
import { submissionDetail } from './detail';
import { humanActor } from './events';

export interface ExportedFile {
  filename: string;
  mime: string;
  content: string | Uint8Array;
}

export async function decisionReport(workspace: WorkspaceContext, person: Person, id: string): Promise<ExportedFile> {
  const { buildDecisionReport } = await workspace.modules.reporting();
  const detail = submissionDetail(workspace, await workspace.submissions.open(id), person);
  const events = await auditTrail(workspace);
  const now = workspace.now();
  const content = await buildDecisionReport({
    detail,
    events,
    chain: await verifyTrail(workspace, events),
    guide: detail.analysis ? workspace.guides.version(detail.analysis.guideVersion) : workspace.guides.current(),
    generatedAt: now.toISOString(),
    generatedBy: person,
  });
  return recorded(workspace, person, { filename: `${id}-report.pdf`, mime: 'application/pdf', content }, `the report on ${id}`, id);
}

export async function auditPackage(workspace: WorkspaceContext, person: Person, id: string): Promise<ExportedFile> {
  const { buildAuditPackage } = await workspace.modules.reporting();
  const file = await workspace.submissions.open(id);
  const events = await auditTrail(workspace);
  const now = workspace.now();
  const content = buildAuditPackage({
    workspaceId: workspace.platform.publicId,
    detail: submissionDetail(workspace, file, person),
    analyses: file.analyses(),
    runs: file.runs(),
    events,
    chain: await verifyTrail(workspace, events),
    guides: workspace.guides.versions(),
    policyAttempts: file.policyAttempts(),
    generatedAt: now.toISOString(),
    generatedBy: person,
  });
  return recorded(workspace, person, { filename: `${id}-audit.json`, mime: 'application/json', content: JSON.stringify(content, null, 2) }, `the audit package of ${id}`, id);
}

export type CsvExport = 'events' | 'submissions' | 'decisions';

export async function csvExport(workspace: WorkspaceContext, person: Person, subject: CsvExport): Promise<ExportedFile> {
  const { eventsToCsv, submissionsToCsv, decisionsToCsv } = await workspace.modules.reporting();
  const submissions = workspace.submissions.list();
  const csv = (filename: string, title: string, content: string) => recorded(workspace, person, { filename, mime: 'text/csv; charset=utf-8', content }, title);
  switch (subject) {
    case 'events':
      return csv('tarnfield-audit-events.csv', 'the activity log', eventsToCsv(await auditTrail(workspace)));
    case 'submissions':
      return csv('tarnfield-submissions.csv', 'the list of submissions', submissionsToCsv(submissions));
    case 'decisions':
      return csv('tarnfield-decisions.csv', 'the list of decisions', decisionsToCsv(await allDecisions(workspace), submissions));
  }
}

function recorded(workspace: WorkspaceContext, person: Person, file: ExportedFile, title: string, submissionId: string | null = null): ExportedFile {
  const bytes = typeof file.content === 'string' ? new TextEncoder().encode(file.content) : file.content;
  workspace.events.append({
    type: 'export.generated',
    actor: humanActor(person),
    submissionId,
    insured: submissionId && workspace.submissions.insured(submissionId),
    summary: `${person.name} exported ${title}.`,
    data: { filename: file.filename, bytes: bytes.length, sha256: sha256(bytes) },
  });
  return file;
}
