import type { ExtractedTable, LoadedDocument } from '../../contracts';
import { extractPageTables } from './page-tables';
import { extractSheetTables } from './sheet-tables';

/** Tables of a spreadsheet or PDF in reading order. Plain text and emails have no positions to read a table from. */
export function extractTables(doc: LoadedDocument): ExtractedTable[] {
  const { sheets } = doc.parsed;
  return sheets ? sheets.flatMap((sheet) => extractSheetTables(doc, sheet)) : extractPageTables(doc);
}
