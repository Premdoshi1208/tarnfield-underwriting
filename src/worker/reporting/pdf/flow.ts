/**
 * Lays content out from top to bottom and starts new pages when it has to.
 *
 * Guarantees: nothing is drawn below the bottom margin, a heading is never
 * left without the content it introduces, a table header is never left without
 * a row, a header is repeated on every page its table reaches, a total
 * stays with the last row, and a table without a header never leaves its last
 * row alone on a page, where nothing would say what it belongs to.
 */
import type { PDFDocument } from 'pdf-lib';
import { Canvas } from './canvas';
import { addOutline } from './outline';
import type { OutlineEntry } from './outline';
import { layOutRow, placeColumns, rowBaseline, rowHeight, splitRow } from './table';
import type { Cell, Column, PlacedColumn, Row } from './table';
import { COLOR, CONTENT_WIDTH, PAGE, STYLE, baselineOf, tinted } from './theme';
import type { TextStyle } from './theme';
import { Typesetter, toWinAnsi } from './typesetter';

export interface Table {
  /** Columns are scaled together to fill the page width. */
  columns: Column[];
  rows: Cell[][];
  total?: Cell[];
  /** "ruled" separates rows with lines. "plain" is for lists. */
  look?: 'ruled' | 'plain';
  cellStyle?: TextStyle;
  /** Prefer a new page to splitting the table, unless that would leave more than a third of a page blank. */
  keepTogether?: boolean;
}

export interface RunningText {
  title: string;
  reference: string;
  footer: string;
}

/** Something that must stay with the block after it: a heading or a sentence that introduces a table. */
interface Lead {
  /** Space above, dropped at the top of a page. */
  gap: number;
  height: number;
  paint: (canvas: Canvas, top: number) => void;
}

/** Rows taller than this may continue on the next page. Shorter ones move there whole. */
const SPLIT_ABOVE = 130;
/** Smallest part of a split row worth leaving at the foot of a page, or carrying to the next one. */
const MIN_PART = 40;
const LONGEST_INTRODUCTION = 6;
const PAGE_HEIGHT = PAGE.bottom - PAGE.top;

export class Flow {
  private readonly canvases: Canvas[] = [];
  private readonly outline: OutlineEntry[] = [];
  private leads: Lead[] = [];
  private cursor: number = PAGE.top;
  private pageIsEmpty = true;

  private constructor(private readonly pdf: PDFDocument, readonly type: Typesetter, private readonly running: RunningText) {}

  /** Starts with a page that has no running header, ready for a letterhead. */
  static async create(pdf: PDFDocument, running: RunningText, firstPageTop: number): Promise<Flow> {
    const flow = new Flow(pdf, await Typesetter.create(pdf), running);
    flow.addPage();
    flow.cursor = firstPageTop;
    return flow;
  }

  /** Reserves a fixed area and lets the caller paint it. */
  area(height: number, paint: (canvas: Canvas, top: number) => void): void {
    this.reserve(height);
    paint(this.canvas, this.cursor);
    this.advance(height);
  }

  section(number: number, title: string, tag?: string): void {
    const style = STYLE.section;
    const text = toWinAnsi(title);
    this.leads.push({
      gap: 22,
      height: style.leading + 8,
      paint: (canvas, top) => {
        canvas.text(String(number), PAGE.left, top, tinted(style, COLOR.teal));
        canvas.text(text, PAGE.left + 22, top, style);
        if (tag) this.paintTag(canvas, toWinAnsi(tag), top);
        canvas.line(PAGE.left, top + style.leading + 3, PAGE.right, top + style.leading + 3, COLOR.lineStrong, 0.8);
        this.outline.push({ title: `${number}. ${title}`, page: canvas.page, top });
      },
    });
  }

  subsection(title: string): void {
    const text = toWinAnsi(title);
    this.leads.push({ gap: 6, height: STYLE.subsection.leading + 3, paint: (canvas, top) => canvas.text(text, PAGE.left, top, STYLE.subsection) });
  }

  /** A sentence or two that stay with the table they introduce. */
  introduction(text: string, style: TextStyle = STYLE.body): void {
    const lines = this.type.wrap(text, style, CONTENT_WIDTH);
    if (lines.length > LONGEST_INTRODUCTION) {
      this.text(text, style);
      return;
    }
    this.leads.push({
      gap: 0,
      height: lines.length * style.leading + 4,
      paint: (canvas, top) => lines.forEach((line, i) => canvas.text(line, PAGE.left, top + i * style.leading, style)),
    });
  }

  text(text: string, style: TextStyle = STYLE.body): void {
    const lines = this.type.wrap(text, style, CONTENT_WIDTH);
    this.reserve(style.leading * Math.min(lines.length, 2));
    for (let next = 0; next < lines.length; ) {
      const left = lines.length - next;
      let count = Math.min(left, Math.floor((PAGE.bottom - this.cursor) / style.leading));
      if (left - count === 1 && count > 2) count -= 1;
      for (const line of lines.slice(next, next + count)) {
        this.canvas.text(line, PAGE.left, this.cursor, style);
        this.advance(style.leading);
      }
      next += count;
      if (next < lines.length) this.startPage();
    }
    this.space(4);
  }

  table(table: Table): void {
    const { rows: content, look = 'ruled', cellStyle = STYLE.cell } = table;
    if (content.length === 0) return;
    const hasHeader = table.columns.some((column) => column.header);
    const columns = placeColumns(table.columns, { flush: !hasHeader });
    const layOut = (cells: Cell[], style: TextStyle, padding: number) => layOutRow(this.type, cells, columns, style, padding);
    const titles = table.columns.map((column) => column.header ?? '');
    const header = hasHeader ? layOutRow(this.type, titles, columns.map((column) => ({ ...column, oneLine: false })), STYLE.label, 4) : null;
    const rows = content.map((cells) => layOut(cells, cellStyle, look === 'plain' ? 2 : 4.5));
    const total = table.total ? layOut(table.total, STYLE.cellStrong, 5) : null;

    const headerHeight = header ? rowHeight(header) : 0;
    const totalHeight = total ? rowHeight(total) : 0;
    const whole = rows.reduce((sum, row) => sum + rowHeight(row), headerHeight + totalHeight);
    const last = rows.length - 1;
    const lastHeight = rowHeight(rows[last]!);
    const below = (index: number) => (index === last ? totalHeight : index === last - 1 && !header && lastHeight <= SPLIT_ABOVE ? lastHeight + totalHeight : 0);
    const first = rowHeight(rows[0]!);
    const start = headerHeight + (first > SPLIT_ABOVE ? MIN_PART : first + below(0));
    const move = table.keepTogether && whole <= PAGE_HEIGHT && PAGE.bottom - this.cursor < PAGE_HEIGHT / 3;
    this.reserve(move ? whole : start);

    if (header) this.paintHeader(header, columns);
    rows.forEach((row, index) => {
      this.flowRow(row, columns, header, below(index));
      if (look === 'ruled') this.canvas.line(PAGE.left, this.cursor, PAGE.right, this.cursor);
    });
    if (total) {
      this.canvas.line(PAGE.left, this.cursor, PAGE.right, this.cursor, COLOR.ink, 0.8);
      this.paintRow(total, columns);
    }
    this.space(8);
  }

  async finish(): Promise<Uint8Array> {
    this.reserve(0);
    this.canvases.forEach((canvas, index) => {
      canvas.line(PAGE.left, 750, PAGE.right, 750);
      canvas.text(toWinAnsi(this.running.footer), PAGE.left, 755, STYLE.detail);
      canvas.textRight(`Page ${index + 1} of ${this.canvases.length}`, PAGE.right, 755, STYLE.detail);
    });
    addOutline(this.pdf, this.outline);
    return this.pdf.save();
  }

  // ---- Pages ----------------------------------------------------------------

  private get canvas(): Canvas {
    return this.canvases[this.canvases.length - 1]!;
  }

  private advance(height: number): void {
    this.cursor += height;
    this.pageIsEmpty = false;
  }

  private space(points: number): void {
    if (!this.pageIsEmpty) this.cursor += points;
  }

  private addPage(): void {
    this.canvases.push(new Canvas(this.pdf.addPage([PAGE.width, PAGE.height]), this.type));
    this.cursor = PAGE.top;
    this.pageIsEmpty = true;
  }

  private startPage(): void {
    this.addPage();
    const { canvas, type } = this;
    const quiet = tinted(STYLE.cell, COLOR.slate);
    const title = toWinAnsi(this.running.title);
    canvas.mark(PAGE.left, 30, 13);
    canvas.text('Tarnfield', PAGE.left + 19, 31.5, STYLE.cellStrong);
    const titleAt = PAGE.left + 27 + type.width('Tarnfield', STYLE.cellStrong);
    canvas.text(title, titleAt, 31.5, quiet);
    const room = PAGE.right - titleAt - type.width(title, quiet) - 24;
    canvas.textRight(type.truncate(this.running.reference, STYLE.cell, room), PAGE.right, 31.5, STYLE.cell);
    canvas.line(PAGE.left, 50, PAGE.right, 50);
  }

  /** Makes room for a block whose first part is `height` tall, together with everything that leads into it. */
  private reserve(height: number): void {
    const leads = this.leads;
    this.leads = [];
    const needed = leads.reduce((sum, lead) => sum + lead.gap + lead.height, height);
    if (!this.pageIsEmpty && this.cursor + needed > PAGE.bottom) this.startPage();
    for (const lead of leads) {
      this.space(lead.gap);
      lead.paint(this.canvas, this.cursor);
      this.advance(lead.height);
    }
  }

  private paintTag(canvas: Canvas, tag: string, top: number): void {
    const width = this.type.width(tag, STYLE.label) + 12;
    canvas.panel(PAGE.right - width, top + 0.5, width, 14, { border: COLOR.lineStrong, radius: 3 });
    canvas.text(tag, PAGE.right - width + 6, top + 2.5, STYLE.label);
  }

  // ---- Tables -------------------------------------------------------------------

  /** Draws a row, moving or splitting it across pages when it does not fit. `keep` is space needed right below it. */
  private flowRow(row: Row, columns: PlacedColumn[], header: Row | null, keep: number): void {
    let rest = row;
    for (let freshPage = false; ; freshPage = true) {
      const height = rowHeight(rest);
      const room = PAGE.bottom - this.cursor;
      if (height + keep <= room) break;
      if (freshPage || (height > SPLIT_ABOVE && room >= MIN_PART)) {
        const [now, later] = splitRow(rest, Math.min(room, height - MIN_PART));
        this.paintRow(now, columns);
        rest = later;
      }
      this.startPage();
      if (header) this.paintHeader(header, columns);
    }
    this.paintRow(rest, columns);
  }

  private paintHeader(header: Row, columns: PlacedColumn[]): void {
    this.canvas.fillRectangle(PAGE.left, this.cursor, CONTENT_WIDTH, rowHeight(header), COLOR.paper);
    this.paintRow(header, columns);
    this.canvas.line(PAGE.left, this.cursor, PAGE.right, this.cursor, COLOR.lineStrong, 0.8);
  }

  private paintRow(row: Row, columns: PlacedColumn[]): void {
    const baseline = rowBaseline(row);
    row.cells.forEach((lines, index) => {
      const column = columns[index]!;
      const [first] = lines;
      let top = this.cursor + row.padding + (first ? baseline - baselineOf(first.style) : 0);
      lines.forEach((line, i) => {
        if (i > 0) top += line.gap;
        if (line.marker) this.canvas.text(line.marker, column.x, top, line.style);
        if (column.align === 'right') this.canvas.textRight(line.text, column.x + column.width, top, line.style);
        else this.canvas.text(line.text, column.x + line.indent, top, line.style);
        top += line.style.leading;
      });
    });
    this.advance(rowHeight(row));
  }
}

export type { Block, Cell, Column } from './table';
