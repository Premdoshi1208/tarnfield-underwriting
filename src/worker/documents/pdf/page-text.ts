import type { PDFPageProxy, TextItem } from 'unpdf/pdfjs';
import type { TextMeter } from '../text-meter';
import { boxAround, compose, toReadingFrame, type Box, type Matrix, type PageSize, type Turn } from './geometry';

/** A piece of text as the PDF draws it, placed in the reading frame of its direction, in points. */
export interface TextRun {
  text: string;
  x0: number;
  x1: number;
  top: number;
  bottom: number;
  /** Font size in points. */
  size: number;
}

export interface PageText {
  /** Runs by reading direction, the direction with the most text first. */
  byTurn: Array<{ turn: Turn; runs: TextRun[] }>;
  /** Text at any other angle, such as a diagonal stamp. Boxes are in page coordinates. */
  slanted: Array<{ text: string; box: Box }>;
  /** Visible characters on the page. */
  characters: number;
}

/** Slant, in degrees, below which text still counts as horizontal or vertical. */
const MAX_SLANT = 4;

/**
 * Reach of letters above and below the baseline, in font sizes. These are the
 * values of Arial. The metrics in the file are not used, because they are often
 * missing or absurd, and one height for all fonts keeps mixed lines level.
 */
const ASCENT = 0.905;
const DESCENT = 0.212;

const CONTROL_AND_ZERO_WIDTH = /(?!\s)\p{Cc}|[\u200B-\u200F\u2060\uFEFF]/gu;

/** One line of plain text: no control characters, single ordinary spaces. */
export function tidyText(text: string): string {
  return text.replace(CONTROL_AND_ZERO_WIDTH, '').replace(/\s+/g, ' ').trim();
}

export function countCharacters(text: string): number {
  return text.replace(/\s/g, '').length;
}

/** Takes the text from PDF.js in portions, so that `meter` can stop it. */
export async function readTextItems(page: PDFPageProxy, meter: TextMeter): Promise<TextItem[]> {
  const items: TextItem[] = [];
  const portions = page.streamTextContent().getReader();
  try {
    for (;;) {
      const { done, value } = await portions.read();
      if (done) return items;
      for (const item of (value as { items: Array<TextItem | object> }).items) {
        if (!('str' in item)) continue;
        meter.add(item.str);
        items.push(item);
      }
    }
  } catch (error) {
    // Closing a document waits forever for a text stream that nobody reads.
    await portions.cancel(error);
    throw error;
  }
}

export function collectText(items: TextItem[], viewportTransform: Matrix, page: PageSize): PageText {
  const byTurn = new Map<Turn, TextRun[]>();
  const slanted: PageText['slanted'] = [];
  let characters = 0;
  const unit = Math.hypot(viewportTransform[0], viewportTransform[1]);

  for (const item of items) {
    const text = tidyText(item.str);
    if (!text) continue;
    characters += countCharacters(text);

    const [a, b, c, d, x, y] = compose(viewportTransform, item.transform as unknown as Matrix);
    const size = Math.hypot(c, d) || Math.hypot(a, b);
    const width = item.width * unit;
    const angle = (Math.atan2(b, a) * 180) / Math.PI;
    const turn = (((Math.round(angle / 90) % 4) + 4) % 4) as Turn;

    if (Math.abs(angle - Math.round(angle / 90) * 90) > MAX_SLANT) {
      const along: [number, number] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
      const corner = (distance: number, rise: number): [number, number] => [
        x + along[0] * distance + along[1] * rise,
        y + along[1] * distance - along[0] * rise,
      ];
      const corners = [corner(0, -DESCENT * size), corner(0, ASCENT * size), corner(width, -DESCENT * size), corner(width, ASCENT * size)];
      slanted.push({ text, box: boxAround(corners) });
      continue;
    }

    const [x0, baseline] = toReadingFrame(turn, page, x, y);
    const run: TextRun = { text, x0, x1: x0 + width, top: baseline - ASCENT * size, bottom: baseline + DESCENT * size, size };
    const runs = byTurn.get(turn);
    if (runs) runs.push(run);
    else byTurn.set(turn, [run]);
  }

  const amount = (runs: TextRun[]) => runs.reduce((sum, run) => sum + run.text.length, 0);
  return {
    byTurn: [...byTurn].map(([turn, runs]) => ({ turn, runs })).sort((p, q) => amount(q.runs) - amount(p.runs)),
    slanted,
    characters,
  };
}
