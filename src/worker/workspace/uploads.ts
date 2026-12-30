/** Turns files that arrive from outside into documents, or into a reason why they were not accepted. */
import { z } from 'zod';
import { LIMITS } from '../../shared/api';
import type { DocKind, DocSource, DocumentRecord, Message, ParsedDocument } from '../../shared/domain';
import { formatBytes } from '../../shared/format';
import type { OcrLayer } from '../contracts';
import { sha256 } from './canonical';
import type { WorkspaceContext } from './context';
import { ApiError } from './errors';
import type { Modules } from './modules';
import type { SubmissionEditor, SubmissionFile } from './submissions';

export interface IncomingFile {
  filename: string;
  mime: string;
  bytes: Uint8Array;
  /** Text recognized in the browser, for pages that are only an image. */
  ocr?: OcrLayer;
  /** Set for files that ship with the app. They are linked, not copied. */
  url?: string;
}

export interface AcceptedFile extends IncomingFile {
  kind: DocKind;
  sha256: string;
  parsed: ParsedDocument;
}

export interface RejectedFile {
  filename: string;
  reason: string;
}

const Box = z.tuple([z.number(), z.number(), z.number(), z.number()]);
const RecognizedText = z.object({ text: z.string().max(2_000), bbox: Box });
const OcrInput = z.record(z.string(), z.object({
  engine: z.string().max(80),
  pages: z.array(z.object({
    page: z.number().int().positive(),
    width: z.number().positive(),
    height: z.number().positive(),
    lines: z.array(RecognizedText.extend({ confidence: z.number().min(0).max(1), segments: z.array(RecognizedText).max(60).optional() })).max(500),
  })).max(LIMITS.maxPdfPages),
}));

/** Reads the `files` parts and the optional `ocr` part of a multipart request. */
export async function filesFrom(form: FormData): Promise<IncomingFile[]> {
  const files = (form.getAll('files') as Array<File | string>).filter((part): part is File => typeof part !== 'string');
  if (files.length > LIMITS.maxFilesPerSubmission) throw new ApiError('invalid_request', `Attach up to ${LIMITS.maxFilesPerSubmission} files at a time. You attached ${files.length}.`);
  const total = files.reduce((sum, file) => sum + file.size, 0);
  if (total > LIMITS.maxTotalUploadBytes) {
    throw new ApiError('invalid_request', `The files add up to ${formatBytes(total)}. The limit is ${formatBytes(LIMITS.maxTotalUploadBytes)} for one submission.`);
  }
  const layers = ocrLayers(form.get('ocr'));
  return Promise.all(files.map(async (file) => ({ filename: file.name, mime: file.type, bytes: new Uint8Array(await file.arrayBuffer()), ocr: layers[file.name] })));
}

/** Thirty dense pages stay below this. Reading more would take too much of the 128 MB that a Worker has. */
const MAX_OCR_TEXT = 2 * 1024 * 1024;

function ocrLayers(part: unknown): Record<string, OcrLayer> {
  if (typeof part !== 'string') return {};
  if (part.length > MAX_OCR_TEXT) throw new ApiError('invalid_request', 'The scanned pages hold more text than can be sent at once. Attach fewer scanned files at a time.');
  const result = OcrInput.safeParse(jsonOrNull(part));
  if (!result.success) throw new ApiError('invalid_request', 'The recognized text for a scanned page could not be read. Attach the file again.');
  return result.data as Record<string, OcrLayer>;
}

export function jsonOrNull(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * What a submission and the whole workspace may still take. All visitors share the storage.
 * Asked before files are read, and again when they are stored, because others may arrive meanwhile.
 */
export function assertRoomFor(workspace: WorkspaceContext, onFile: DocumentRecord[], incoming: IncomingFile[]): void {
  const files = onFile.filter((document) => document.kind !== 'email');
  if (files.length + incoming.length > LIMITS.maxDocumentsOnFile) {
    throw new ApiError('invalid_request', `A submission holds up to ${LIMITS.maxDocumentsOnFile} files, and ${files.length} are on this one already.`);
  }
  const size = (items: Array<{ bytes: number }>) => items.reduce((sum, { bytes }) => sum + bytes, 0);
  const added = size(incoming.map(({ bytes }) => ({ bytes: bytes.length })));
  if (size(files) + added > LIMITS.maxBytesOnFile) {
    throw new ApiError('invalid_request', `The files of a submission add up to ${formatBytes(LIMITS.maxBytesOnFile)} at most. Attach smaller ones.`);
  }
  const [stored] = workspace.sql.query<{ bytes: number }>('SELECT COALESCE(SUM(LENGTH(bytes)), 0) AS bytes FROM document_files');
  if (stored!.bytes + added > LIMITS.maxWorkspaceBytes) {
    throw new ApiError('conflict', `This demo workspace stores up to ${formatBytes(LIMITS.maxWorkspaceBytes)} of uploads. Reset it to start again.`);
  }
}

/** Parses files one after the other. A file that cannot be used never stops the others. */
export async function acceptFiles(modules: Modules, files: IncomingFile[], onFile: DocumentRecord[] = []): Promise<{ accepted: AcceptedFile[]; rejected: RejectedFile[] }> {
  const accepted: AcceptedFile[] = [];
  const rejected: RejectedFile[] = [];
  const names = new Set(onFile.map((document) => document.filename));
  const known = new Map(onFile.map((document) => [document.sha256, document.filename]));
  for (const file of files) {
    const filename = availableName(cleanName(file.filename), names);
    const digest = sha256(file.bytes);
    const twin = known.get(digest);
    if (twin !== undefined) {
      rejected.push({ filename, reason: `The same file is already here as ${twin}.` });
      continue;
    }
    const result = await modules.documents.parseDocument({ filename, mime: file.mime, bytes: file.bytes, ocr: file.ocr });
    if (!result.ok) {
      rejected.push({ filename, reason: result.message });
      continue;
    }
    names.add(filename);
    known.set(digest, filename);
    accepted.push({ ...file, filename, mime: result.mime, kind: result.kind, sha256: digest, parsed: result.doc });
  }
  return { accepted, rejected };
}

/** For routes that change an existing submission and have no way to report a file that was left out. */
export async function acceptAllFiles(workspace: WorkspaceContext, submission: SubmissionFile, files: IncomingFile[]): Promise<AcceptedFile[]> {
  const onFile = submission.documents();
  assertRoomFor(workspace, onFile, files);
  const { accepted, rejected } = await acceptFiles(workspace.modules, files, onFile);
  if (rejected.length > 0) {
    const reasons = rejected.map(({ filename, reason }) => `${filename}: ${reason}`).join(' ');
    throw new ApiError('unsupported_file', `Nothing was added, because a file could not be used. ${reasons}`, Object.fromEntries(rejected.map(({ filename, reason }) => [filename, reason])));
  }
  return accepted;
}

/** An email is stored as a document too, so that its text can be cited like any other source. */
export interface EmailDocument {
  parsed: ParsedDocument;
  filename: string;
}

export function storeFiles(workspace: WorkspaceContext, file: SubmissionEditor, files: AcceptedFile[], origin: { source: DocSource; messageId: string | null }): DocumentRecord[] {
  assertRoomFor(workspace, file.documents(), files);
  return files.map((item) => {
    const id = documentId(file.summary.id, item.sha256);
    const record: DocumentRecord = {
      ...common(file, id, origin),
      filename: item.filename,
      mime: item.mime,
      kind: item.kind,
      bytes: item.bytes.length,
      sha256: item.sha256,
      pageCount: item.parsed.pages?.length,
      textQuality: item.parsed.quality,
      url: item.url ?? `/api/documents/${id}/file`,
    };
    file.addDocument(record, item.parsed, item.url ? null : item.bytes);
    recordReceipt(file, record);
    return record;
  });
}

export function storeEmail(file: SubmissionEditor, message: Message, { parsed, filename }: EmailDocument, source: DocSource): DocumentRecord {
  const bytes = new TextEncoder().encode(parsed.text);
  const digest = sha256(bytes);
  // Two emails may have the same words, so the message is part of what identifies this one.
  const id = documentId(file.summary.id, sha256(`${message.id} ${digest}`));
  const record: DocumentRecord = {
    ...common(file, id, { source, messageId: message.id }),
    filename: availableName(filename, new Set(file.documents().map((document) => document.filename))),
    mime: 'text/plain',
    kind: 'email',
    bytes: bytes.length,
    sha256: digest,
    textQuality: parsed.quality,
    url: `/api/documents/${id}/file`,
  };
  file.addDocument(record, parsed, null);
  recordReceipt(file, record);
  return record;
}

const documentId = (submissionId: string, digest: string) => `doc-${submissionId}-${digest.slice(0, 12)}`;

const common = (file: SubmissionEditor, id: string, { source, messageId }: { source: DocSource; messageId: string | null }) =>
  ({ id, submissionId: file.summary.id, receivedAt: file.at, source, messageId, classification: null, parseStatus: 'parsed' as const });

function recordReceipt(file: SubmissionEditor, { id, filename, kind, bytes, sha256: digest }: DocumentRecord): void {
  file.record({ type: 'document.received', summary: `${filename} received, ${formatBytes(bytes)}.`, data: { documentId: id, filename, kind, bytes, sha256: digest } });
}

const extensionOf = (name: string) => (/\.[A-Za-z0-9]{1,8}$/.exec(name)?.[0] ?? '');

const MAX_NAME = 120;

/** Keeps the last part of a path and drops characters that have a meaning in paths, headers or markup. */
function cleanName(name: string): string {
  const base = name.normalize('NFC').split(/[\\/]/).at(-1)!.replace(/[\p{Cc}\p{Bidi_Control}<>:"|?*]/gu, ' ').replace(/\s+/g, ' ').trim();
  const extension = extensionOf(base);
  // The cut may fall inside a character that takes two code units, such as an emoji. The first half is dropped as well.
  const stem = base.slice(0, base.length - extension.length).slice(0, MAX_NAME - extension.length).replace(/[\uD800-\uDBFF]$/, '');
  return `${stem || 'Unnamed file'}${extension}`;
}

/** "Loss run.pdf" becomes "Loss run (2).pdf" when the name is taken, so that a citation always names one file. */
function availableName(name: string, taken: ReadonlySet<string>): string {
  const extension = extensionOf(name);
  const stem = name.slice(0, name.length - extension.length);
  let candidate = name;
  for (let n = 2; taken.has(candidate); n += 1) candidate = `${stem} (${n})${extension}`;
  return candidate;
}
