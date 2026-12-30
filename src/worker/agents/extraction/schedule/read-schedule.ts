/** Reads the schedules of values into one list of locations. */
import type { LocationRow, SourceRef } from '../../../../shared/domain';
import { parseMoney } from '../../../../shared/format';
import { addressSimilarity, SAME_ADDRESS } from '../../../analysis';
import { DECISION_MODEL } from '../../../ai';
import type { ExtractedTable, ModelGateway } from '../../../contracts';
import { groundQuote } from '../../../documents';
import type { CaseDocument } from '../../case/case-documents';
import { withRowIds } from '../row-ids';
import type { Statement } from '../statement';
import type { ColumnMap } from './columns';
import { knownColumns, mapColumns } from './columns';
import type { LocationDraft } from './read-rows';
import { isLocationTable, readRows } from './read-rows';

export interface Schedule {
  documentId: string;
  receivedAt: string;
  rows: LocationDraft[];
  statedTotal: { value: number; source: SourceRef } | null;
  insured: Statement | null;
}

/** Tables with fewer columns are notes or legends. */
const LEAST_COLUMNS = 4;
const LINES_ABOVE = 4;

const isCandidate = ({ columns, rows }: ExtractedTable): boolean => rows.length > 0 && columns.filter(({ header }) => header.trim() !== '').length >= LEAST_COLUMNS;

/** Text above the first table, without the row and column names of a sheet. */
function linesAbove({ parsed }: CaseDocument, table: ExtractedTable): string[] {
  const firstRow = table.rows[0]!.ref.start ?? 0;
  const heading = table.columns.find(({ header }) => header.trim() !== '')!.header;
  return parsed.text.slice(0, firstRow).split('\n')
    .map((line) => line.replace(/^Row \d+ \| /, '').replace(/(?:^|\| )[A-Z]{1,2}: /g, '').trim())
    .filter((line) => line !== '' && !line.startsWith('Sheet: ') && !line.includes(heading))
    .slice(0, LINES_ABOVE);
}

export async function readSchedule(document: CaseDocument, tables: ExtractedTable[], models: ModelGateway | null): Promise<Schedule> {
  const read = await Promise.all(tables.filter(isCandidate).map(async (table, position) => {
    const map = models ? await mapColumns(table, position === 0 ? linesAbove(document, table) : [], document.record.filename, models) : knownColumns(table);
    return { table, map };
  }));
  const schedules = read.filter(({ map }) => isLocationTable(map));
  const totals = schedules.flatMap(({ table, map }) => totalOf(table, map) ?? []);
  return {
    documentId: document.record.id,
    receivedAt: document.record.receivedAt,
    rows: schedules.flatMap(({ table, map }) => readRows(table, map)),
    // Several tables with a total each have no printed grand total.
    statedTotal: totals.length === 1 ? totals[0]! : null,
    insured: read.map(({ map }) => insuredFrom(document, map.insuredLine)).find((statement) => statement !== null) ?? null,
  };
}

function totalOf(table: ExtractedTable, { columns }: ColumnMap): Schedule['statedTotal'] {
  const cell = columns.total && table.totals?.cells[columns.total.index];
  const value = cell ? (typeof cell.value === 'number' ? cell.value : parseMoney(cell.text)) : null;
  return cell && value !== null ? { value, source: cell.ref } : null;
}

/** What titles add to a name, for example "Delmar Print Works, LLC: property schedule". */
const TITLE_WORDS = /[\s,:;–-]*\b(?:(?:updated|revised|corrected|property|insured)\s+)*(?:schedule|statement|list|locations?)(?:\s+(?:of|and)\s+(?:values|locations|property|insured values))?\s*$/i;
const NAME_LABEL = /^(?:named insured|insured|applicant|client|account)\s*:\s*/i;

function insuredFrom(document: CaseDocument, line: ColumnMap['insuredLine']): Statement | null {
  const name = (line?.text.split(/\s{3,}/)[0] ?? '').replace(NAME_LABEL, '').replace(TITLE_WORDS, '').trim();
  const source = name === '' ? null : groundQuote(document, name);
  return line && source && { key: 'named_insured', value: name, sources: [source], confidence: line.probability, method: 'spreadsheet_parser', model: DECISION_MODEL };
}

const fullAddress = ({ address, city, state, zip }: Pick<LocationRow, 'address' | 'city' | 'state' | 'zip'>): string => [address, city, [state, zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');

const isSamePlace = (a: LocationDraft, b: LocationDraft): boolean => a.address !== null && b.address !== null && addressSimilarity(fullAddress(a), fullAddress(b)) >= SAME_ADDRESS;

/** The newest schedule replaces older ones. Schedules that arrived together complete each other. */
export function mergeSchedules(schedules: Schedule[], known: LocationRow[], corrected: string[]): { rows: LocationRow[]; statedTotal: number | null } {
  const readable = schedules.filter(({ rows }) => rows.length > 0);
  const latest = readable.map(({ receivedAt }) => receivedAt).sort().at(-1);
  const current = readable.filter(({ receivedAt }) => receivedAt === latest);
  const rows: LocationDraft[] = [];
  for (const schedule of current) {
    const others = [...rows];
    rows.push(...schedule.rows.filter((row) => !others.some((other) => isSamePlace(other, row))));
  }
  return {
    rows: withRowIds(rows, { prefix: 'loc', known, isSame: isSamePlace, corrected }).map((row, index) => ({ ...row, number: index + 1 })),
    // The total of one schedule says nothing about several.
    statedTotal: current.length === 1 ? (current[0]!.statedTotal?.value ?? null) : null,
  };
}
