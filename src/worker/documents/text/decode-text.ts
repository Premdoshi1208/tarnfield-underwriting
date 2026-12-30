import { ParseFailure } from '../parse-failure';

/**
 * Text of a file in UTF-8, UTF-16 with a byte order mark, or Windows-1252, which
 * older spreadsheet exports still use. Line ends become "\n".
 */
export function decodeText(bytes: Uint8Array): string {
  return decode(bytes).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}

function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  if (bytes.includes(0)) throw new ParseFailure('malformed', 'The file contains binary data, not text. Send it as a PDF, XLSX, CSV or TXT file.');
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}
