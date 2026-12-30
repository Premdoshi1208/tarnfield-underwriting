/** Paper, colours and type for printed reports. Positions are in points, measured from the top left. */
import { rgb } from 'pdf-lib';
import type { RGB } from 'pdf-lib';

const hex = (code: string): RGB => {
  const channel = (at: number) => parseInt(code.slice(at, at + 2), 16) / 255;
  return rgb(channel(1), channel(3), channel(5));
};

export const COLOR = {
  ink: hex('#14233B'),
  teal: hex('#0E6B63'),
  slate: hex('#5A6B82'),
  amber: hex('#9A5B00'),
  red: hex('#A62B1F'),
  line: hex('#E4DFD5'),
  lineStrong: hex('#CFC8BA'),
  paper: hex('#F7F5F0'),
  white: hex('#FFFFFF'),
  /** Text on ink. */
  mist: hex('#B9C4D3'),
  honey: hex('#F6D98F'),
  /** Reflection lines in the brand mark. */
  tarn: hex('#BFE3DC'),
} as const;

/** US Letter. */
export const PAGE = { width: 612, height: 792, left: 48, right: 564, top: 64, bottom: 738 } as const;
export const CONTENT_WIDTH = PAGE.right - PAGE.left;

export type FontName = 'regular' | 'bold';

export interface TextStyle {
  font: FontName;
  size: number;
  leading: number;
  color: RGB;
}

const style = (font: FontName, size: number, leading: number, color: RGB = COLOR.ink): TextStyle => ({ font, size, leading, color });

export const STYLE = {
  title: style('bold', 20, 24),
  section: style('bold', 12, 16),
  subsection: style('bold', 9.5, 13),
  outcome: style('bold', 15, 19),
  figure: style('bold', 12.5, 16),
  body: style('regular', 9, 12.5),
  strong: style('bold', 9, 12.5),
  note: style('regular', 8.5, 11.5, COLOR.slate),
  cell: style('regular', 8, 10.5),
  cellStrong: style('bold', 8, 10.5),
  detail: style('regular', 7.5, 10, COLOR.slate),
  label: style('bold', 7.5, 10, COLOR.slate),
  fingerprint: style('regular', 7, 9.5, COLOR.slate),
} as const satisfies Record<string, TextStyle>;

export const tinted = (base: TextStyle, color: RGB): TextStyle => ({ ...base, color });

/** Distance from the top of a line box to its baseline. It depends on the leading alone, so sizes can be mixed in one row. */
export const baselineOf = ({ leading }: Pick<TextStyle, 'leading'>): number => 0.77 * leading;
