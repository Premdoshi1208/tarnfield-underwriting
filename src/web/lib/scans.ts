/**
 * Reads pages that are only a picture, such as a scanned loss run.
 *
 * Tesseract runs in this browser tab. The pages are not sent to another
 * service, and their text travels with the upload, marked as recognized.
 */
import type { Worker } from 'tesseract.js';
import { LIMITS } from '../../shared/api';
import { layOutRecognizedLine, type OcrLayer, type OcrPage } from '../../shared/ocr';
import { openPdf, type pdfjs } from './pdfjs';

/** Fewer characters than this are a stamp or a page number on a picture, not the text of a page. */
const FEW_CHARACTERS = 25;
/** Reading takes a few seconds a page. Later pages arrive without text, and the server says so. */
const MAX_PAGES = 12;
const DPI = 200;
const POINTS_PER_INCH = 72;

export async function readScans(files: File[], onProgress: (message: string) => void): Promise<Record<string, OcrLayer>> {
  const layers: Record<string, OcrLayer> = {};
  let engine: Promise<Worker> | null = null;
  let remaining = MAX_PAGES;
  try {
    for (const file of files) {
      const opening = openPdf({ data: await file.arrayBuffer() });
      try {
        // A damaged or protected file is not opened here. The server refuses it with a reason.
        const pdf = await opening.promise.catch(() => null);
        const pictures = pdf ? (await pagesWithoutText(pdf)).slice(0, remaining) : [];
        remaining -= pictures.length;
        for (const [index, page] of pictures.entries()) {
          onProgress(`${file.name} is a scan. Reading page ${index + 1} of ${pictures.length} in your browser.`);
          engine ??= startEngine();
          const { version, page: read } = await recognize(await engine, page);
          (layers[file.name] ??= { engine: `Tesseract ${version}`, pages: [] }).pages.push(read);
        }
      } finally {
        void opening.destroy();
      }
    }
    return layers;
  } finally {
    void engine?.then((worker) => worker.terminate());
  }
}

async function pagesWithoutText(pdf: pdfjs.PDFDocumentProxy): Promise<pdfjs.PDFPageProxy[]> {
  const numbers = Array.from({ length: Math.min(pdf.numPages, LIMITS.maxPdfPages) }, (_, index) => index + 1);
  const pages = await Promise.all(numbers.map((number) => pdf.getPage(number)));
  const characters = await Promise.all(pages.map(async (page) => (await page.getTextContent()).items.reduce((sum, item) => sum + ('str' in item ? item.str.trim().length : 0), 0)));
  return pages.filter((_, index) => characters[index]! < FEW_CHARACTERS);
}

async function startEngine(): Promise<Worker> {
  const { createWorker, OEM, PSM } = await import('tesseract.js');
  const worker = await createWorker('eng', OEM.LSTM_ONLY, { workerPath: '/ocr/worker.min.js', corePath: '/ocr/core', langPath: '/ocr/language', workerBlobURL: false, cacheMethod: 'none' });
  // One block of text keeps the rows of a table together. Columns are told apart by their gaps.
  await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, user_defined_dpi: String(DPI) });
  return worker;
}

async function recognize(worker: Worker, page: pdfjs.PDFPageProxy): Promise<{ version: string; page: OcrPage }> {
  const viewport = page.getViewport({ scale: DPI / POINTS_PER_INCH });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport }).promise;
  const { data } = await worker.recognize(canvas, {}, { blocks: true });
  const lines = (data.blocks ?? []).flatMap((block) => block.paragraphs).flatMap((paragraph) => paragraph.lines);
  const { width, height } = page.getViewport({ scale: 1 });
  return {
    version: data.version,
    page: {
      page: page.pageNumber,
      width,
      height,
      lines: lines
        .map((line) => line.words.flatMap(({ text, confidence, bbox }) => (text.trim() ? [{ text: text.trim(), confidence: confidence / 100, box: [bbox.x0, bbox.y0, bbox.x1, bbox.y1] as [number, number, number, number] }] : [])))
        .filter((words) => words.length > 0)
        .map((words) => layOutRecognizedLine(words, canvas)),
    },
  };
}
