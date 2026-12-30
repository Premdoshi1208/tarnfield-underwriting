/** Decides what each column of a schedule holds. Only the headings are interpreted by a model. The figures are read from the cells by code. */
import { foldWords } from '../../../analysis/text';
import type { DecisionQuestion, ExtractedTable, ModelGateway } from '../../../contracts';
import { choiceIn } from '../../run/decisions';
import { oneLine, shorten } from '../../run/prompt';

export type Column =
  | 'number' | 'name' | 'address' | 'city' | 'state' | 'zip' | 'building' | 'contents' | 'businessIncome' | 'total' | 'construction' | 'isoClass'
  | 'yearBuilt' | 'roofYear' | 'stories' | 'squareFeet' | 'occupancy' | 'sprinklers' | 'alarm' | 'coastMiles' | 'floodZone';

interface Meaning {
  column: Column;
  /** How the option reads for the model, explained where headings are often abbreviated. */
  option: string;
  explained?: string;
  /** Whether a cell can hold this at all. It spares the model questions that the cell answers. */
  fits(sample: string): boolean;
  /** Headings that need no interpretation, for when no model answers. */
  known: string[];
}

const isNumber = (sample: string): boolean => /^\$?\s*\d[\d,]*(?:\.\d+)?$/.test(sample);
const isText = (sample: string): boolean => !isNumber(sample);
const isYear = (sample: string): boolean => /^(?:1[789]|20)\d\d$/.test(sample);
const isPlainNumber = (least: number, most: number) => (sample: string): boolean => {
  const value = Number(sample.replaceAll(',', ''));
  return isNumber(sample) && !sample.startsWith('$') && value >= least && value <= most;
};
/** Some schedules state their values in thousands. */
const isValue = (sample: string): boolean => sample.startsWith('$') || sample === '0' || (isPlainNumber(200, Infinity)(sample) && !isYear(sample));

const MEANINGS: Meaning[] = [
  { column: 'number', option: 'location_number', fits: isPlainNumber(0, 1_000), known: ['loc', 'loc no', 'location', 'no', 'number'] },
  { column: 'building', option: 'building_value', explained: 'Building or its replacement cost (RCV)', fits: isValue, known: ['building value', 'building', 'bldg rcv', 'building limit', 'buildings'] },
  { column: 'contents', option: 'contents_value', explained: 'Contents or business personal property (BPP)', fits: isValue, known: ['contents value', 'contents', 'bpp contents', 'bpp', 'personal property'] },
  { column: 'businessIncome', option: 'business_income', explained: 'Business income (BI) with or without extra expense (EE)', fits: isValue, known: ['business income', 'bus income', 'bi ee', 'bi', 'business income value'] },
  { column: 'total', option: 'total_value', explained: 'All values of the location together (TIV)', fits: isValue, known: ['total insured value', 'total value', 'tiv', 'total', 'total values'] },
  { column: 'yearBuilt', option: 'year_built', fits: isYear, known: ['year built', 'built', 'yr blt', 'yr built'] },
  { column: 'roofYear', option: 'roof_year', fits: isYear, known: ['roof year', 'roof yr', 'roof', 'year of roof'] },
  { column: 'stories', option: 'stories', fits: isPlainNumber(0, 120), known: ['stories', 'sty', 'floors', 'no of stories'] },
  { column: 'squareFeet', option: 'floor_area', fits: isPlainNumber(200, 10_000_000), known: ['square feet', 'area sf', 'sq ft', 'area'] },
  { column: 'coastMiles', option: 'miles_to_coast', fits: isPlainNumber(0, 5_000), known: ['miles to coast', 'coast mi', 'dist to coast mi', 'distance to coast'] },
  { column: 'zip', option: 'zip_code', fits: (sample) => /^\d{5}(?:-\d{4})?$/.test(sample), known: ['zip', 'zip code', 'postal code'] },
  { column: 'isoClass', option: 'iso_class', fits: isPlainNumber(1, 6), known: ['iso class', 'iso', 'iso code'] },
  { column: 'name', option: 'location_name', fits: isText, known: ['location name', 'premises', 'bldg site', 'site', 'building name', 'name'] },
  { column: 'address', option: 'street_address', fits: isText, known: ['street address', 'address', 'property address', 'street'] },
  { column: 'city', option: 'city', fits: isText, known: ['city', 'city state', 'town'] },
  { column: 'state', option: 'state', fits: isText, known: ['state', 'st'] },
  { column: 'construction', option: 'construction', fits: isText, known: ['construction', 'const', 'construction type'] },
  { column: 'occupancy', option: 'use_of_building', fits: isText, known: ['occupancy', 'use', 'description of occupancy'] },
  { column: 'sprinklers', option: 'sprinklers', fits: isText, known: ['sprinklered', 'sprinklers', 'sprk', 'sprinkler'] },
  { column: 'alarm', option: 'alarm', fits: isText, known: ['alarm', 'alarms', 'fire alarm'] },
  { column: 'floodZone', option: 'flood_zone', fits: isText, known: ['flood zone', 'flood', 'fema zone'] },
];
const OTHER = 'something_else';

export interface ColumnMap {
  /** Position in the table and the probability that the heading was understood correctly. */
  columns: Partial<Record<Column, { index: number; probability: number }>>;
  /** The line above the table with the name of the insured. */
  insuredLine: { text: string; probability: number } | null;
}

const samplesOf = ({ rows }: ExtractedTable, index: number): string[] => rows.flatMap(({ cells }) => (cells[index]?.text ? [oneLine(cells[index].text)] : [])).slice(0, 2);

const optionsFor = (samples: string[]): Record<string, string | null> => Object.fromEntries([...MEANINGS.filter(({ fits }) => samples.every(fits)).map(({ option, explained = null }) => [option, explained]), [OTHER, null]]);

const SAMPLE_LENGTH = 40;

export async function mapColumns(table: ExtractedTable, linesAbove: string[], filename: string, models: ModelGateway): Promise<ColumnMap> {
  const headed = table.columns.filter(({ header }) => header.trim() !== '');
  const state = [
    'Columns of a schedule of insured buildings, with their first values:',
    ...headed.map(({ index, header }) => `${index + 1}. "${oneLine(header)}": ${samplesOf(table, index).map((sample) => shorten(sample, SAMPLE_LENGTH)).join('; ') || 'empty'}`),
    ...(linesAbove.length > 0 ? ['Lines above the table:', ...linesAbove.map((line, index) => `line_${index + 1}: ${line}`)] : []),
  ].join('\n');
  const questions: Record<string, DecisionQuestion> = Object.fromEntries(headed.map(({ index, header }) => [
    `column_${index + 1}`, { type: 'choice', instructions: `What does column ${index + 1}, "${oneLine(header)}", hold?`, criteria: optionsFor(samplesOf(table, index)) },
  ]));
  if (linesAbove.length > 0) {
    questions.insured = { type: 'choice', instructions: 'Which line names the business that owns or occupies the buildings?', criteria: Object.fromEntries([...linesAbove.map((_line, index) => [`line_${index + 1}`, null]), ['none', null]]) };
  }
  const { value: answers } = await models.decide({ purpose: `Understand the columns of ${filename}`, state, questions });

  const candidates = headed.flatMap(({ index }) => {
    const answer = choiceIn(answers, `column_${index + 1}`);
    const meaning = MEANINGS.find(({ option }) => option === answer?.choice);
    return meaning && answer ? [{ column: meaning.column, index, probability: answer.probability }] : [];
  });
  const insured = choiceIn(answers, 'insured');
  const line = linesAbove.find((_text, index) => insured?.choice === `line_${index + 1}`);
  return { columns: strongest(candidates), insuredLine: insured && line !== undefined ? { text: line, probability: insured.probability } : null };
}

/** Two headings can be taken for the same thing. The clearer one wins. */
function strongest(candidates: Array<{ column: Column; index: number; probability: number }>): ColumnMap['columns'] {
  const columns: ColumnMap['columns'] = {};
  for (const { column, index, probability } of candidates) {
    if (probability > (columns[column]?.probability ?? 0)) columns[column] = { index, probability };
  }
  return columns;
}

/** For when no model answers. Only headings that mean one thing everywhere are used. */
export function knownColumns(table: ExtractedTable): ColumnMap {
  const candidates = table.columns.flatMap(({ index, header }) => {
    const heading = foldWords(header);
    const meaning = MEANINGS.find(({ known }) => known.includes(heading));
    return meaning ? [{ column: meaning.column, index, probability: 1 }] : [];
  });
  return { columns: strongest(candidates), insuredLine: null };
}
