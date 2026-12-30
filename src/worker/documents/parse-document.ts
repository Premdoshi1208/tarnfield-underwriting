import { LIMITS } from '../../shared/api';
import type { ParsedDocument } from '../../shared/domain';
import { formatBytes } from '../../shared/format';
import type { ParseInput, ParseResult } from '../contracts';
import { claimedKind, detectType, type FileKind } from './detect-type';
import { ParseFailure } from './parse-failure';
import { parsePdf } from './pdf/parse-pdf';
import { parseCsv } from './sheet/parse-csv';
import { parseXlsx } from './sheet/parse-xlsx';
import { parseTxt } from './text/parse-text';

const MIME_TYPES: Record<FileKind, string> = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv',
  txt: 'text/plain',
};

/** Reads a file of unknown origin. Bad input is an expected result here, never an exception. */
export async function parseDocument(input: ParseInput): Promise<ParseResult> {
  let kind = claimedKind(input.filename);
  try {
    const { byteLength } = input.bytes;
    if (byteLength === 0) throw new ParseFailure('empty', 'The file is empty.');
    if (byteLength > LIMITS.maxFileBytes) {
      throw new ParseFailure('too_large', `The file is ${formatBytes(byteLength)}. The limit is ${formatBytes(LIMITS.maxFileBytes)}. Send a smaller file.`);
    }
    kind = detectType(input.filename, input.bytes);
    return { ok: true, kind, mime: MIME_TYPES[kind], doc: await parseAs(kind, input) };
  } catch (error) {
    if (error instanceof ParseFailure) return { ok: false, kind, code: error.code, message: error.message };
    return { ok: false, kind, code: 'malformed', message: 'The file is damaged and cannot be read. Ask for a new copy.' };
  }
}

function parseAs(kind: FileKind, { bytes, filename, ocr }: ParseInput): Promise<ParsedDocument> | ParsedDocument {
  switch (kind) {
    case 'pdf': return parsePdf(bytes, ocr);
    case 'xlsx': return parseXlsx(bytes);
    case 'csv': return parseCsv(bytes, filename);
    case 'txt': return parseTxt(bytes);
  }
}
