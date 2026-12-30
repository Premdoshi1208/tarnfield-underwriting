import type { PDFDocumentProxy } from 'unpdf/pdfjs';
import type { PageInfo, ParsedDocument } from '../../../shared/domain';
import type { OcrLayer } from '../../contracts';
import { ParseFailure } from '../parse-failure';
import { TextMeter } from '../text-meter';
import { assemble, type PageLayout } from './assemble';
import { readFields } from './form-fields';
import type { Matrix, PageSize } from './geometry';
import { openPdf } from './open-pdf';
import { readDrawing, type PageDrawing } from './page-drawing';
import { collectText, countCharacters, readTextItems, type PageText } from './page-text';
import { placeNativeLines, placeOcrLines, type OcrPage } from './place-lines';
import { measureStreams } from './stream-sizes';

/** A page with fewer characters than this has no text layer worth reading. */
const SPARSE_TEXT = 24;
/** A scan may carry a received stamp or a page number as real text. */
const STAMP_TEXT = 200;
const FULL_PAGE_PICTURE = 0.6;
/** Pictures and outlined letters that show there is something to read. */
const VISIBLE_PICTURE = 0.1;
const OUTLINED_TEXT_STROKES = 150;

/** The only content of a dynamic form until Adobe Reader replaces it. */
const DYNAMIC_FORM_NOTICE = /Please wait\.{3}\s*If this message is not eventually replaced/;

/** The runtime has 128 MB of memory, and PDF.js holds each unpacked stream there twice. */
const MAX_UNPACKED_BYTES = 40 * 1024 * 1024;
const MAX_STREAM_BYTES = 16 * 1024 * 1024;
/** A drawing takes about a hundred times the memory of its commands. Site plans and maps go beyond this. */
const MAX_DRAWING_BYTES = 768 * 1024;

const US_LETTER: PageSize = { width: 612, height: 792 };
/** Stands for a drawing that was not read. A page without text then counts as a picture and not as blank. */
const UNKNOWN_DRAWING: PageDrawing = { rules: [], strokes: Infinity, pictureCoverage: 0, hidesText: false };

export async function parsePdf(bytes: Uint8Array, ocr?: OcrLayer): Promise<ParsedDocument> {
  const { total, largest } = measureStreams(bytes, MAX_UNPACKED_BYTES);
  if (total > MAX_UNPACKED_BYTES || largest > MAX_STREAM_BYTES) {
    throw new ParseFailure('too_large', 'The PDF unpacks to far more content than a document of this size should hold. Print it to a new PDF and send that.');
  }
  const readsDrawings = largest <= MAX_DRAWING_BYTES;

  const pdf = await openPdf(bytes);
  try {
    const pages: PageLayout[] = [];
    const meter = new TextMeter();
    for (let number = 1; number <= pdf.numPages; number += 1) {
      const ocrPage = ocr?.pages.find((page) => page.page === number);
      try {
        pages.push(await readPage(pdf, number, { ocrPage, readsDrawings, meter }));
      } catch (error) {
        if (error instanceof ParseFailure) throw error;
        // One damaged page must not hide the others.
        pages.push(damagedPage(number, pages.at(-1)?.info));
      }
    }
    if (pages.every((page) => page.quality === 'damaged')) {
      throw new ParseFailure('malformed', 'None of the pages in this PDF could be read. The file is damaged. Ask for a new copy.');
    }
    const document = assemble(pages);
    if (DYNAMIC_FORM_NOTICE.test(document.text)) {
      throw new ParseFailure('unsupported_type', 'This PDF is a dynamic form that only Adobe Reader can show. Print it to a new PDF and send that.');
    }
    return document;
  } finally {
    await pdf.loadingTask.destroy();
  }
}

interface PageOptions {
  ocrPage: OcrPage | undefined;
  readsDrawings: boolean;
  meter: TextMeter;
}

async function readPage(pdf: PDFDocumentProxy, number: number, { ocrPage, readsDrawings, meter }: PageOptions): Promise<PageLayout> {
  const page = await pdf.getPage(number);
  const viewport = page.getViewport({ scale: 1 });
  const size: PageSize = { width: viewport.width, height: viewport.height };
  const transform = viewport.transform as unknown as Matrix;
  const info = describePage(number, size);

  // Rules and form fields add to the text. A page is still worth reading without them.
  const [items, operators, annotations] = await Promise.all([
    readTextItems(page, meter),
    readsDrawings ? page.getOperatorList().catch(() => null) : null,
    page.getAnnotations().catch(() => []),
  ]);
  const text = collectText(items, transform, size);
  const drawing = operators ? readDrawing(operators, transform, size) : UNKNOWN_DRAWING;
  const fields = readFields(annotations, transform);
  for (const field of fields) meter.add(field.text);
  page.cleanup();

  if (fields.length === 0 && lacksText(text, drawing)) {
    if (ocrPage && charactersIn(ocrPage) > text.characters) {
      const lines = placeOcrLines(ocrPage);
      for (const segment of lines.flat()) meter.add(segment.text);
      return { info, quality: 'ocr', lines };
    }
    if (drawing.pictureCoverage >= VISIBLE_PICTURE || drawing.strokes >= OUTLINED_TEXT_STROKES) {
      return { info, quality: 'unreadable', lines: placeNativeLines(text, drawing.rules, size) };
    }
  }

  const upright = text.byTurn.find((group) => group.turn === 0);
  if (upright) upright.runs.push(...fields);
  else if (fields.length > 0) text.byTurn.push({ turn: 0, runs: fields });
  const isSearchableScan = drawing.hidesText && drawing.pictureCoverage >= FULL_PAGE_PICTURE;
  return { info, quality: isSearchableScan ? 'ocr' : 'native', lines: placeNativeLines(text, drawing.rules, size) };
}

function lacksText({ characters }: PageText, { pictureCoverage }: PageDrawing): boolean {
  return characters < SPARSE_TEXT || (characters < STAMP_TEXT && pictureCoverage >= FULL_PAGE_PICTURE);
}

function charactersIn(page: OcrPage): number {
  return page.lines.reduce((sum, line) => sum + countCharacters(line.text), 0);
}

function damagedPage(number: number, neighbor: PageInfo | undefined): PageLayout {
  return { info: describePage(number, neighbor ?? US_LETTER), quality: 'damaged', lines: [] };
}

function describePage(page: number, { width, height }: PageSize): PageInfo {
  const round = (value: number) => Math.round(value * 100) / 100;
  return { page, width: round(width), height: round(height) };
}
