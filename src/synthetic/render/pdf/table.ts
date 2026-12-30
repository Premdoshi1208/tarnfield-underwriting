/** Tables whose columns are measured from their content, with a header that repeats on every page. */
import type { RGB } from 'pdf-lib';
import { drawBand } from './band';
import type { BandCell } from './band';
import type { Align, Composer, TextStyle } from './composer';

export interface TableColumn {
  header: string;
  align?: Align;
  /** Text columns may wrap when space is short. Figures and dates never do. */
  wraps?: boolean;
  /** Upper limit for the natural width of a text column, before spare width is shared out. */
  maxWidth?: number;
}

export interface TableSpec {
  columns: readonly TableColumn[];
  rows: readonly string[][];
  totals?: readonly string[];
  header: TextStyle;
  body: TextStyle;
  total?: TextStyle;
  headerFill?: RGB;
  stripe?: RGB;
  rule: RGB;
  paddingX?: number;
  paddingY?: number;
  /** Column widths measured elsewhere, so that several tables line up. */
  widths?: readonly number[];
}

const PADDING_X = 5;
const PADDING_Y = 4;

export function drawTable(page: Composer, spec: TableSpec): void {
  const { paddingX = PADDING_X, paddingY = PADDING_Y } = spec;
  const widths = spec.widths ?? columnWidths(page, spec);
  const cells = (values: readonly string[], style: TextStyle, fill?: RGB): BandCell[] =>
    spec.columns.map((column, index) => ({ width: widths[index]!, text: values[index] ?? '', style, align: column.align, fill }));
  const drawHeader = () => drawBand(page, cells(spec.columns.map((column) => column.header), spec.header, spec.headerFill), {
    paddingX, paddingY, alignBottom: true, underline: spec.rule,
  });

  page.reserve(openingHeight(page, spec, widths));
  drawHeader();
  spec.rows.forEach((row, index) => {
    drawBand(page, cells(row, spec.body, index % 2 === 1 ? spec.stripe : undefined), { paddingX, paddingY, underline: spec.rule, onPageBreak: drawHeader });
  });
  if (spec.totals) {
    drawBand(page, cells(spec.totals, spec.total ?? spec.body), { paddingX, paddingY: paddingY + 1, underline: spec.rule, onPageBreak: drawHeader });
  }
}

/** Height of the header and the first row, which should never be separated. Very long first rows may still split. */
export function openingHeight(page: Composer, spec: TableSpec, widths: readonly number[]): number {
  const { paddingX = PADDING_X, paddingY = PADDING_Y } = spec;
  const lines = (values: readonly string[], style: TextStyle) =>
    Math.max(1, ...values.map((value, index) => page.wrap(value, style, widths[index]! - paddingX * 2).length));
  const header = lines(spec.columns.map((column) => column.header), spec.header) * spec.header.leading;
  const firstRow = Math.min(6, lines(spec.rows[0] ?? [], spec.body)) * spec.body.leading;
  return header + firstRow + paddingY * 4;
}

/** Width the table needs before any cell has to wrap. Headers may take two lines. */
export function naturalWidth(page: Composer, spec: TableSpec): number {
  return sum(contentWidths(page, spec, 2));
}

/** Text columns can be squeezed to this width before headers are asked to wrap instead. */
const COMFORTABLE_TEXT_COLUMN = 130;

/**
 * Columns get the width their content needs, with headers on one line when
 * there is room. Spare width goes to the text columns, and a shortfall is taken
 * from the widest of them.
 */
export function columnWidths(page: Composer, spec: TableSpec): number[] {
  const wraps = spec.columns.map((column) => Boolean(column.wraps));
  const squeezed = (widths: number[]) => sum(widths.map((width, index) => (wraps[index] ? Math.min(width, COMFORTABLE_TEXT_COLUMN) : width)));
  const singleLine = contentWidths(page, spec, 1);
  const widths = squeezed(singleLine) <= page.width ? singleLine : contentWidths(page, spec, 2);
  const spare = page.width - sum(widths);
  return spare >= 0 ? widen(widths, wraps, spare) : narrow(widths, wraps, -spare);
}

function contentWidths(page: Composer, spec: TableSpec, headerLines: 1 | 2): number[] {
  return spec.columns.map((column, index) => {
    const header = headerLines === 1 ? page.measure(column.header, spec.header) : twoLineWidth(page, column.header, spec.header);
    const total = page.measure(spec.totals?.[index] ?? '', spec.total ?? spec.body);
    const body = Math.max(0, ...spec.rows.map((row) => page.measure(row[index] ?? '', spec.body)));
    return Math.max(header, total, Math.min(body, column.maxWidth ?? Infinity)) + (spec.paddingX ?? PADDING_X) * 2 + 0.5;
  });
}

/** Narrowest width at which a heading takes no more than two lines. */
function twoLineWidth(page: Composer, heading: string, style: TextStyle): number {
  const words = heading.split(' ');
  const widthOf = (part: string[]) => page.measure(part.join(' '), style);
  return Math.min(...words.map((_, split) => Math.max(widthOf(words.slice(0, split)), widthOf(words.slice(split)))));
}

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);

function widen(widths: number[], wraps: boolean[], spare: number): number[] {
  const flexible = wraps.includes(true) ? wraps : wraps.map(() => true);
  const share = spare / flexible.filter(Boolean).length;
  return widths.map((width, index) => (flexible[index] ? width + share : width));
}

const NARROWEST_TEXT_COLUMN = 34;

/** Lowers the widest text columns together until the table fits. */
function narrow(widths: number[], wraps: boolean[], shortfall: number): number[] {
  const text = widths.filter((_, index) => wraps[index]);
  let low = NARROWEST_TEXT_COLUMN;
  let high = Math.max(low, ...text);
  const saved = (level: number) => sum(text.map((width) => Math.max(0, width - level)));
  for (let step = 0; step < 40; step += 1) {
    const level = (low + high) / 2;
    if (saved(level) > shortfall) low = level;
    else high = level;
  }
  return widths.map((width, index) => (wraps[index] ? Math.min(width, low) : width));
}
