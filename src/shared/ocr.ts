/** Text recognized on pictures of pages: the form in which it travels, and how words become lines. */
import type { BBox } from './domain';

export interface OcrPage {
  page: number;
  /** Page size in points. */
  width: number;
  height: number;
  lines: OcrLine[];
}

export interface OcrLine {
  text: string;
  /** Fractions of the page. */
  bbox: BBox;
  /** 0 to 1. */
  confidence: number;
  segments?: Array<{ text: string; bbox: BBox }>;
}

/** Text layer produced by optical character recognition for pages that are only a picture. */
export interface OcrLayer {
  engine: string;
  pages: OcrPage[];
}

export interface RecognizedWord {
  text: string;
  /** 0 to 1. */
  confidence: number;
  /** Left, top, right and bottom in pixels of the picture. */
  box: [number, number, number, number];
}

/** A gap wider than this share of the text height separates two columns. A space is about a third of it. */
const COLUMN_GAP = 1.1;

/** Joins the words of one line, and splits it into segments where a column ends. */
export function layOutRecognizedLine(words: RecognizedWord[], picture: { width: number; height: number }): OcrLine {
  const round = (n: number) => Math.round(n * 10_000) / 10_000;
  const boxOf = (part: RecognizedWord[]): BBox => [
    round(Math.min(...part.map((word) => word.box[0])) / picture.width),
    round(Math.min(...part.map((word) => word.box[1])) / picture.height),
    round(Math.max(...part.map((word) => word.box[2])) / picture.width),
    round(Math.max(...part.map((word) => word.box[3])) / picture.height),
  ];
  const textOf = (part: RecognizedWord[]) => part.map((word) => word.text).join(' ');
  const height = Math.max(...words.map((word) => word.box[3] - word.box[1]));
  const segments: RecognizedWord[][] = [];
  for (const word of words) {
    const segment = segments.at(-1);
    if (segment && word.box[0] - segment.at(-1)!.box[2] < height * COLUMN_GAP) segment.push(word);
    else segments.push([word]);
  }
  return {
    text: textOf(words),
    bbox: boxOf(words),
    confidence: round(words.reduce((sum, word) => sum + word.confidence, 0) / words.length),
    segments: segments.map((part) => ({ text: textOf(part), bbox: boxOf(part) })),
  };
}
