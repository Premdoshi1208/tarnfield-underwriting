/** Writes the files of a fictional submission below public/, where the app and its visitors can fetch them. */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { SeedReply } from '../../src/shared/seed';
import type { GeneratedFile, GeneratedPackage } from '../../src/synthetic/types';
import type { OcrLayer } from '../../src/worker/contracts';
import { PROJECT_ROOT, PUBLIC_DIR } from './node-platform';

const SCANS = join(PROJECT_ROOT, 'data/scans');

export interface PublishedFile {
  filename: string;
  mime: string;
  bytes: Uint8Array;
  url: string;
  ocr?: OcrLayer;
  ocrUrl?: string;
}

export const sha256Hex = (data: Uint8Array | string): string => createHash('sha256').update(data).digest('hex');

export async function writePublic(url: string, content: Uint8Array | string): Promise<void> {
  const path = join(PUBLIC_DIR, url);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
}

/** Paths use plain names. People see the original file name, which travels in the record. */
const slug = (filename: string): string => {
  const [, stem = filename, extension = ''] = /^(.*?)(\.[A-Za-z0-9]+)?$/.exec(filename) ?? [];
  return `${stem.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}${extension.toLowerCase()}`;
};

export async function publishFiles(folder: string, files: GeneratedFile[]): Promise<PublishedFile[]> {
  return Promise.all(files.map(async (file) => {
    const { bytes, ocr } = file.scanned ? await scanned(file) : { bytes: file.bytes, ocr: undefined };
    const url = `${folder}/${slug(file.filename)}`;
    await writePublic(url, bytes);
    if (!ocr) return { filename: file.filename, mime: file.mime, bytes, url };
    await writePublic(`${url}.ocr.json`, JSON.stringify(ocr));
    return { filename: file.filename, mime: file.mime, bytes, url, ocr, ocrUrl: `${url}.ocr.json` };
  }));
}

interface StoredScan {
  /** Fingerprint of the clean document that was scanned. */
  source: string;
  ocr: OcrLayer;
}

/** Scans are kept in data/scans, so that building the seed only needs Tesseract when such a document changes. */
async function scanned(file: GeneratedFile): Promise<{ bytes: Uint8Array; ocr: OcrLayer }> {
  const source = sha256Hex(file.bytes);
  const base = join(SCANS, slug(file.filename).replace(/\.pdf$/, ''));
  try {
    const stored = JSON.parse(await readFile(`${base}.ocr.json`, 'utf8')) as StoredScan;
    if (stored.source === source) return { bytes: new Uint8Array(await readFile(`${base}.pdf`)), ocr: stored.ocr };
  } catch {
    // Not scanned yet.
  }
  const { scanPdf } = await import('./scan');
  const { pdf, ocr } = await scanPdf(file.bytes);
  await mkdir(SCANS, { recursive: true });
  await writeFile(`${base}.pdf`, pdf);
  await writeFile(`${base}.ocr.json`, JSON.stringify({ source, ocr } satisfies StoredScan));
  return { bytes: pdf, ocr };
}

export async function publishReply(folder: string, reply: GeneratedPackage): Promise<SeedReply> {
  const files = await publishFiles(folder, reply.files);
  return {
    from: `${reply.email.fromName} <${reply.email.from}>`,
    subject: reply.email.subject,
    body: reply.email.body,
    files: files.map(({ filename, mime, bytes, url, ocrUrl }) => ({ filename, mime, bytes: bytes.length, sha256: sha256Hex(bytes), url, ...(ocrUrl ? { ocrUrl } : {}) })),
  };
}
