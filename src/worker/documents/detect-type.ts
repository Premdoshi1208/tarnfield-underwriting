import type { DocKind } from '../../shared/domain';
import { ParseFailure } from './parse-failure';

export type FileKind = Exclude<DocKind, 'email'>;

/** PDF readers accept a few bytes of junk before the header. */
const PDF_HEADER_WINDOW = 1024;

const SUPPORTED = 'Send a PDF, XLSX, CSV or TXT file.';

/**
 * The first bytes decide, and the extension only counts for formats that have no
 * signature. A PDF named .txt is read as a PDF, and a text file named .xlsx is
 * refused instead of being read as something it does not claim to be.
 */
export function detectType(filename: string, bytes: Uint8Array): FileKind {
  const startsWith = (...signature: number[]) => signature.every((byte, index) => bytes[index] === byte);
  const extension = extensionOf(filename);

  if (indexOfAscii(bytes.subarray(0, PDF_HEADER_WINDOW), '%PDF-') >= 0) return 'pdf';
  if (startsWith(0x50, 0x4b, 0x03, 0x04)) {
    if (extension === 'xlsm') throw new ParseFailure('unsupported_type', 'This is a workbook with macros. Save it as a plain .xlsx file and send it again.');
    return 'xlsx';
  }
  if (startsWith(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)) throw oldOfficeFile(bytes);
  if (isPicture(bytes)) throw new ParseFailure('unsupported_type', 'This is a picture, not a document. Save it as a PDF and send it again.');

  if (extension === 'pdf') throw new ParseFailure('malformed', 'The file has a .pdf name, but it is not a PDF. Ask for a new copy.');
  if (extension === 'xlsx') throw new ParseFailure('malformed', 'The file has an .xlsx name, but it is not an Excel workbook. Ask for a new copy.');
  if (extension === 'csv' || extension === 'txt') return extension;
  throw new ParseFailure('unsupported_type', `This file type is not supported. ${SUPPORTED}`);
}

/** What the file was meant to be, for messages about files that could not be read. */
export function claimedKind(filename: string): FileKind | null {
  const extension = extensionOf(filename);
  return extension === 'pdf' || extension === 'xlsx' || extension === 'csv' || extension === 'txt' ? extension : null;
}

function extensionOf(filename: string): string {
  return /\.([^./\\]+)$/.exec(filename.trim())?.[1]?.toLowerCase() ?? '';
}

/** Excel stores password-protected .xlsx files in the container format of its older versions. */
function oldOfficeFile(bytes: Uint8Array): ParseFailure {
  if (indexOfAscii(bytes, Array.from('EncryptedPackage').join('\0')) >= 0) {
    return new ParseFailure('encrypted', 'The workbook is password protected. Remove the password and send it again.');
  }
  return new ParseFailure('unsupported_type', 'This is an older Office file, such as .xls or .doc. Save it as .xlsx or PDF and send it again.');
}

function isPicture(bytes: Uint8Array): boolean {
  const ascii = (offset: number, text: string) => indexOfAscii(bytes.subarray(offset, offset + text.length), text) === 0;
  return ascii(1, 'PNG') || ascii(0, 'GIF8') || ascii(0, 'II*') || ascii(0, 'MM\0*') || ascii(4, 'ftyphei') || ascii(8, 'WEBP') || (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff);
}

export function indexOfAscii(bytes: Uint8Array, text: string): number {
  const last = bytes.length - text.length;
  for (let start = bytes.indexOf(text.charCodeAt(0)); start >= 0 && start <= last; start = bytes.indexOf(text.charCodeAt(0), start + 1)) {
    let matched = 1;
    while (matched < text.length && bytes[start + matched] === text.charCodeAt(matched)) matched += 1;
    if (matched === text.length) return start;
  }
  return -1;
}
