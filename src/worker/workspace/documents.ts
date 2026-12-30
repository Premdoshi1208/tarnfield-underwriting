/** Finds stored documents by id and gives back their original content. */
import type { DocKind, DocumentRecord } from '../../shared/domain';
import type { WorkspaceContext } from './context';
import { ApiError } from './errors';
import type { ExportedFile } from './exports';
import type { SubmissionFile } from './submissions';

export interface FiledDocument {
  document: DocumentRecord;
  file: SubmissionFile;
}

export async function findDocument(workspace: WorkspaceContext, id: string): Promise<FiledDocument> {
  const submissionId = workspace.digest.documents[id] ?? workspace.submissions.records('document').find((document) => document.id === id)?.submissionId;
  const file = submissionId === undefined ? null : await workspace.submissions.open(submissionId);
  const document = file?.documents().find((candidate) => candidate.id === id);
  if (!file || !document) throw new ApiError('not_found', 'This document is not in the workspace. It may have been removed by a reset.');
  return { document, file };
}

/** Decided by what the content was found to be, never by what the sender claimed. */
const SERVED_AS: Record<DocKind, string> = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  email: 'text/plain; charset=utf-8',
};

/** The original file, or the address of the static copy for documents that ship with the app. */
export function originalOf({ document, file }: FiledDocument): ExportedFile | { url: string } {
  if (!document.url.startsWith('/api/')) return { url: document.url };
  const isEmail = document.kind === 'email';
  const content = isEmail ? file.parsedDocument(document.id)?.text : file.originalFile(document.id);
  if (content === undefined || content === null) throw new ApiError('not_found', `The original of ${document.filename} is not available.`);
  return { filename: isEmail ? `${document.filename}.txt` : document.filename, mime: SERVED_AS[document.kind], content };
}
