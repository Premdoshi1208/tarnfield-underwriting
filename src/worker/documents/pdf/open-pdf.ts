import { getDocumentProxy } from 'unpdf';
import type { PDFDocumentProxy } from 'unpdf/pdfjs';
import { LIMITS } from '../../../shared/api';
import { indexOfAscii } from '../detect-type';
import { ParseFailure } from '../parse-failure';

/** Some mail systems pad attachments, so the end marker may sit a little before the last byte. */
const TRAILER_WINDOW = 4096;

/**
 * PDF.js rebuilds a truncated file from whatever is left and reports success,
 * so missing pages would go unnoticed. A complete file always names its
 * cross-reference table at the end.
 */
function endsProperly(bytes: Uint8Array): boolean {
  const tail = bytes.subarray(-TRAILER_WINDOW);
  return indexOfAscii(tail, 'startxref') >= 0 || indexOfAscii(tail, '%%EOF') >= 0;
}

const OPTIONS = {
  verbosity: 0,
  /** Pictures are never decoded. A scanned page would not fit into memory. */
  maxImageSize: 0,
  // Under Node, unpdf would use the fonts of pdfjs-dist, which a Worker does not have. Tests and seeding must read a file the way the Worker does.
  useSystemFonts: true,
  standardFontDataUrl: undefined,
  cMapUrl: undefined,
  wasmUrl: undefined,
};

export async function openPdf(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  if (!endsProperly(bytes)) throw new ParseFailure('malformed', 'The PDF is cut off before its end. Ask for a complete copy.');

  let pdf: PDFDocumentProxy;
  try {
    // PDF.js takes ownership of the memory and leaves the caller with an empty file, hence the copy. A slice of a Node Buffer would not be one.
    pdf = await getDocumentProxy(new Uint8Array(bytes), OPTIONS);
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException') {
      throw new ParseFailure('encrypted', 'The PDF is password protected. Remove the password and send it again.');
    }
    throw new ParseFailure('malformed', 'The PDF is damaged and cannot be opened. Ask for a new copy.');
  }

  if (pdf.numPages > LIMITS.maxPdfPages) {
    const { numPages } = pdf;
    await pdf.loadingTask.destroy();
    throw new ParseFailure('too_many_pages', `The PDF has ${numPages} pages. The limit is ${LIMITS.maxPdfPages}. Split it and send the pages that matter.`);
  }
  return pdf;
}
