/** What a model needs to see of a document to say what it is and whether it gives orders to software. */
import type { SheetData } from '../../../shared/domain';
import type { CaseDocument } from '../case/case-documents';
import { LIMITS } from '../run/limits';

/** Enough rows to recognize a table. Hundreds more of the same kind say nothing new. */
const ROWS_SHOWN = 6;
/** Cells with a sentence are always shown, because that is where a message to the reader would be. */
const SENTENCE_LENGTH = 40;

function sheetText({ name, cells }: SheetData): string {
  const firstRows = [...new Set(cells.map((cell) => cell.r))].sort((a, b) => a - b).slice(0, ROWS_SHOWN);
  const rows = firstRows.map((row) => cells.filter((cell) => cell.r === row && cell.w !== '').map((cell) => cell.w).join(' | '));
  const sentences = cells.filter((cell) => !firstRows.includes(cell.r) && cell.w.length >= SENTENCE_LENGTH).map((cell) => cell.w);
  return [`Sheet ${name}`, ...rows, ...sentences].join('\n');
}

/** The whole document in parts that each fit into one question. */
export function screeningParts({ parsed }: CaseDocument): string[] {
  const text = parsed.sheets ? parsed.sheets.map(sheetText).join('\n\n') : parsed.text;
  const parts: string[] = [];
  for (let rest = text; rest !== '' && parts.length < LIMITS.screenedParts;) {
    const lastLine = rest.lastIndexOf('\n', LIMITS.screenedPartCharacters);
    const end = rest.length <= LIMITS.screenedPartCharacters ? rest.length : lastLine > 0 ? lastLine : LIMITS.screenedPartCharacters;
    parts.push(rest.slice(0, end));
    rest = rest.slice(end).trimStart();
  }
  return parts.length > 0 ? parts : [''];
}
