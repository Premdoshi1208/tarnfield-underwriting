/**
 * Makes a scanned document out of a generated PDF, and reads it back with
 * optical character recognition.
 *
 * The page is rendered to pixels, turned a little, given paper color and
 * sensor noise, and stored as a JPEG inside a new PDF that has no text layer.
 * Tesseract then reads the degraded image, so the confidences are real ones.
 */
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { chromium } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { layOutRecognizedLine, type OcrLayer, type OcrPage, type RecognizedWord } from '../../src/shared/ocr';

const run = promisify(execFile);
const DPI = 200;
const POINTS_PER_INCH = 72;
const PDFJS = new URL('../../node_modules/pdfjs-dist/build/', import.meta.url);

interface PageImage {
  jpeg: Buffer;
  /** Page size in points. */
  width: number;
  height: number;
}

export async function scanPdf(pdf: Uint8Array): Promise<{ pdf: Uint8Array; ocr: OcrLayer }> {
  const pages = await photograph(pdf);
  return { pdf: await imageOnlyPdf(pages), ocr: await recognize(pages) };
}

async function photograph(pdf: Uint8Array): Promise<PageImage[]> {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    // tsx wraps named functions in this helper, which the browser does not have.
    await page.addInitScript('globalThis.__name = (fn) => fn');
    await page.route('https://scan.invalid/**', async (route) => {
      const name = new URL(route.request().url()).pathname.slice(1);
      if (name === '') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>scan</title>' });
      return route.fulfill({ contentType: 'text/javascript', body: await readFile(new URL(name, PDFJS)) });
    });
    await page.goto('https://scan.invalid/');
    const images = await page.evaluate(renderAsScan, { base64: Buffer.from(pdf).toString('base64'), scale: DPI / POINTS_PER_INCH });
    return images.map(({ base64, width, height }) => ({ jpeg: Buffer.from(base64, 'base64'), width, height }));
  } finally {
    await browser.close();
  }
}

/** Runs in the browser. */
async function renderAsScan({ base64, scale }: { base64: string; scale: number }) {
  const pdfjsUrl = 'https://scan.invalid/pdf.min.mjs';
  const pdfjs = (await import(/* @vite-ignore */ pdfjsUrl)) as typeof import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = 'https://scan.invalid/pdf.worker.min.mjs';
  const source = await pdfjs.getDocument({ data: Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)) }).promise;
  // A fixed sequence, so that the same document always gives the same scan.
  let state = 20_261_230;
  const random = () => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) & 0x7fffffff;
    return state / 0x7fffffff;
  };
  const result: Array<{ base64: string; width: number; height: number }> = [];
  for (let number = 1; number <= source.numPages; number += 1) {
    const page = await source.getPage(number);
    const viewport = page.getViewport({ scale });
    const clean = document.createElement('canvas');
    clean.width = Math.round(viewport.width);
    clean.height = Math.round(viewport.height);
    await page.render({ canvas: clean, viewport }).promise;

    const scan = document.createElement('canvas');
    scan.width = clean.width;
    scan.height = clean.height;
    const context = scan.getContext('2d')!;
    context.fillStyle = '#f3f1ec';
    context.fillRect(0, 0, scan.width, scan.height);
    context.translate(scan.width / 2, scan.height / 2);
    context.rotate((number % 2 ? 0.45 : -0.3) * (Math.PI / 180));
    context.translate(-scan.width / 2, -scan.height / 2);
    context.globalCompositeOperation = 'multiply';
    context.filter = 'grayscale(1) blur(0.6px) contrast(0.92)';
    context.drawImage(clean, 0, 0);
    context.setTransform(1, 0, 0, 1, 0, 0);
    const pixels = context.getImageData(0, 0, scan.width, scan.height);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const noise = (random() - 0.5) * 22;
      for (let channel = 0; channel < 3; channel += 1) pixels.data[i + channel] = Math.max(0, Math.min(255, pixels.data[i + channel]! + noise));
    }
    context.globalCompositeOperation = 'source-over';
    context.putImageData(pixels, 0, 0);
    result.push({ base64: scan.toDataURL('image/jpeg', 0.62).split(',')[1]!, width: viewport.width / scale, height: viewport.height / scale });
  }
  return result;
}

async function imageOnlyPdf(pages: PageImage[]): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  document.setTitle('Scanned document');
  document.setProducer('Desktop scanner');
  const fixed = new Date('2026-12-30T00:00:00Z');
  document.setCreationDate(fixed);
  document.setModificationDate(fixed);
  for (const { jpeg, width, height } of pages) {
    const image = await document.embedJpg(jpeg);
    document.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height });
  }
  return document.save();
}

async function recognize(pages: PageImage[]): Promise<OcrLayer> {
  const folder = await mkdtemp(join(tmpdir(), 'tarnfield-scan-'));
  try {
    const { stdout } = await run('tesseract', ['--version']);
    const engine = stdout.split('\n')[0]!.replace(/^tesseract /, 'Tesseract ');
    return {
      engine,
      pages: await Promise.all(pages.map(async ({ jpeg, width, height }, index) => {
        const image = join(folder, `page-${index + 1}.jpg`);
        await writeFile(image, jpeg);
        const { stdout: tsv } = await run('tesseract', [image, 'stdout', '--dpi', String(DPI), '--psm', '6', 'tsv'], { maxBuffer: 16 * 1024 * 1024 });
        return { page: index + 1, width, height, lines: linesOf(tsv, (width * DPI) / POINTS_PER_INCH, (height * DPI) / POINTS_PER_INCH) };
      })),
    };
  } finally {
    await rm(folder, { recursive: true });
  }
}

function linesOf(tsv: string, width: number, height: number): OcrPage['lines'] {
  const lines = new Map<string, RecognizedWord[]>();
  for (const row of tsv.split('\n').slice(1)) {
    const [level, , block, paragraph, line, , left, top, across, down, confidence, text] = row.split('\t');
    if (level !== '5' || !text?.trim()) continue;
    const key = `${block}.${paragraph}.${line}`;
    const [x, y, w, h] = [left, top, across, down].map(Number) as [number, number, number, number];
    lines.set(key, [...(lines.get(key) ?? []), { text: text.trim(), confidence: Number(confidence) / 100, box: [x, y, x + w, y + h] }]);
  }
  return [...lines.values()].map((words) => layOutRecognizedLine(words, { width, height }));
}
