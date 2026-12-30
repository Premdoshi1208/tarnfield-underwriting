/** Adds the section list that PDF viewers show in their sidebar. */
import { PDFHexString, PDFName, PDFNull, PDFNumber } from 'pdf-lib';
import type { PDFDocument, PDFPage } from 'pdf-lib';
import { PAGE } from './theme';

export interface OutlineEntry {
  title: string;
  page: PDFPage;
  /** Distance from the top of the page. */
  top: number;
}

export function addOutline(pdf: PDFDocument, entries: OutlineEntry[]): void {
  if (entries.length === 0) return;
  const { context } = pdf;
  const root = context.nextRef();
  const refs = entries.map(() => context.nextRef());
  entries.forEach((entry, index) => {
    const item = context.obj({ Parent: root, Dest: [entry.page.ref, PDFName.of('XYZ'), PDFNull, PDFNumber.of(PAGE.height - entry.top + 12), PDFNull] });
    item.set(PDFName.of('Title'), PDFHexString.fromText(entry.title));
    const previous = refs[index - 1];
    const next = refs[index + 1];
    if (previous) item.set(PDFName.of('Prev'), previous);
    if (next) item.set(PDFName.of('Next'), next);
    context.assign(refs[index]!, item);
  });
  context.assign(root, context.obj({ Type: 'Outlines', First: refs[0]!, Last: refs.at(-1)!, Count: entries.length }));
  pdf.catalog.set(PDFName.of('Outlines'), root);
}
