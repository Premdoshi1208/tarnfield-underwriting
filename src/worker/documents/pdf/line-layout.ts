import { estimateWidth } from './character-widths';
import type { TextRun } from './page-text';

export interface LayoutSegment {
  text: string;
  x0: number;
  x1: number;
  top: number;
  bottom: number;
}

export interface LayoutLine {
  segments: LayoutSegment[];
}

/** A vertical rule or box edge in the reading frame. */
export interface VerticalRule {
  x: number;
  top: number;
  bottom: number;
}

/** All distances are in font sizes, so the same rules hold for small print and headlines. */
const MIN_SHARED_HEIGHT = 0.6;
const WORD_GAP = 0.12;
/** Spaces reach 0.65 in monospaced and justified type. Narrow table columns stand 0.75 apart. */
const CELL_GAP = 0.7;
/** With a rule between them, texts this close are still two cells. */
const RULED_CELL_GAP = 0.15;
/** Lower rules are underlines, highlights and strike-throughs. */
const MIN_RULE_HEIGHT = 1.4;

/** Groups text runs into visual lines, top to bottom, and splits every line at its column gaps. */
export function layOutLines(runs: TextRun[], rules: VerticalRule[]): LayoutLine[] {
  return groupIntoLines(runs.flatMap((run) => splitAtRules(run, rules))).map((line) => ({
    segments: cellsOf(line, rules).map(toSegment),
  }));
}

// ---- Lines -----------------------------------------------------------------

const middle = (box: { top: number; bottom: number }) => (box.top + box.bottom) / 2;

/** Shared height as a fraction of the lower of the two boxes. */
function sharedHeight(a: LayoutSegment | TextRun, b: LayoutSegment | TextRun): number {
  const shared = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return shared / Math.min(a.bottom - a.top, b.bottom - b.top);
}

function sharedWidth(a: LayoutSegment | TextRun, b: LayoutSegment | TextRun): number {
  const shared = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  return shared / Math.max(1, Math.min(a.x1 - a.x0, b.x1 - b.x0));
}

/**
 * Puts boxes that sit side by side on one line. Each box is compared with its
 * nearest neighbor on a line instead of the whole line, so slightly tilted
 * scans keep their lines, and boxes that overlap sideways never share one.
 */
export function groupIntoLines<T extends TextRun | LayoutSegment>(boxes: T[]): T[][] {
  const lines: T[][] = [];
  const reach = boxes.reduce((tallest, box) => Math.max(tallest, box.bottom - box.top), 0) / 2;
  /** Lines that this box or a later one may still touch, with their lower ends. */
  let open: Array<{ line: T[]; bottom: number }> = [];
  for (const box of [...boxes].sort((a, b) => middle(a) - middle(b) || a.x0 - b.x0)) {
    open = open.filter(({ bottom }) => bottom > middle(box) - reach);
    let home: (typeof open)[number] | null = null;
    let closest = MIN_SHARED_HEIGHT;
    let isRepeat = false;
    for (const candidate of open) {
      if (candidate.bottom <= box.top) continue;
      const { line } = candidate;
      const neighbor = line.reduce((best, other) => (distance(box, other) < distance(box, best) ? other : best));
      const shared = sharedHeight(box, neighbor);
      if (shared < closest) continue;
      const covering = line.filter((other) => sharedWidth(box, other) > 0.3);
      // Bold type is sometimes faked by drawing the same text twice, a hair apart.
      isRepeat ||= covering.some((other) => other.text === box.text && sharedWidth(box, other) > 0.8 && sharedHeight(box, other) > 0.8);
      if (covering.length > 0) continue;
      home = candidate;
      closest = shared;
    }
    if (isRepeat) continue;
    if (home) {
      home.line.push(box);
      home.bottom = Math.max(home.bottom, box.bottom);
    } else {
      const line = [box];
      lines.push(line);
      open.push({ line, bottom: box.bottom });
    }
  }
  for (const line of lines) line.sort((a, b) => a.x0 - b.x0);
  return lines.sort((a, b) => middle(a[0]!) - middle(b[0]!) || a[0]!.x0 - b[0]!.x0);
}

function distance(a: { x0: number; x1: number }, b: { x0: number; x1: number }): number {
  return Math.max(0, a.x0 - b.x1, b.x0 - a.x1);
}

// ---- Cells -----------------------------------------------------------------

/** Distance between two runs on a line, in units of the smaller font. */
function gapBetween(left: TextRun, right: TextRun): number {
  return (right.x0 - left.x1) / Math.min(left.size, right.size);
}

function cellsOf(line: TextRun[], rules: VerticalRule[]): TextRun[][] {
  const cells: TextRun[][] = [];
  for (const run of line) {
    const cell = cells.at(-1);
    const previous = cell?.at(-1);
    if (cell && previous && !isCellGap(previous, run, rules)) cell.push(run);
    else cells.push([run]);
  }
  return cells;
}

function isCellGap(left: TextRun, right: TextRun, rules: VerticalRule[]): boolean {
  const gap = gapBetween(left, right);
  if (gap >= CELL_GAP) return true;
  return gap >= RULED_CELL_GAP && rules.some((rule) => rule.x >= left.x1 - 1 && rule.x <= right.x0 + 1 && passes(rule, right));
}

/** True when the rule runs past the text instead of just touching it. */
function passes(rule: VerticalRule, run: TextRun): boolean {
  const center = middle(run);
  return rule.bottom - rule.top >= MIN_RULE_HEIGHT * run.size && rule.top <= center && rule.bottom >= center;
}

/** PDF.js joins texts closer than 0.6 font sizes into one run, even across a table rule. This takes them apart again. */
function splitAtRules(run: TextRun, rules: VerticalRule[]): TextRun[] {
  const scale = (run.x1 - run.x0) / estimateWidth(run.text);
  const placeOf = (index: number) => run.x0 + estimateWidth(run.text.slice(0, index)) * scale;
  const spaces = [...run.text.matchAll(/ /g)].map((match) => match.index);

  for (const rule of rules) {
    if (rule.x <= run.x0 + run.size / 2 || rule.x >= run.x1 - run.size / 2 || !passes(rule, run)) continue;
    const split = spaces.find((index) => Math.abs(placeOf(index) - rule.x) <= run.size / 2);
    if (split === undefined) continue;
    const left = { ...run, text: run.text.slice(0, split), x1: Math.min(placeOf(split), rule.x) };
    const right = { ...run, text: run.text.slice(split + 1), x0: Math.max(placeOf(split + 1), rule.x) };
    return [...splitAtRules(left, rules), ...splitAtRules(right, rules)];
  }
  return [run];
}

function toSegment(runs: TextRun[]): LayoutSegment {
  let text = '';
  runs.forEach((run, index) => {
    const previous = runs[index - 1];
    text += previous && gapBetween(previous, run) >= WORD_GAP ? ` ${run.text}` : run.text;
  });
  return {
    text,
    x0: runs[0]!.x0,
    x1: Math.max(...runs.map((run) => run.x1)),
    top: Math.min(...runs.map((run) => run.top)),
    bottom: Math.max(...runs.map((run) => run.bottom)),
  };
}
