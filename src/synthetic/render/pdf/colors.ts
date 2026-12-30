import { rgb } from 'pdf-lib';
import type { RGB } from 'pdf-lib';

/** "#1F3B63" to a pdf-lib color. */
export function hex(value: string): RGB {
  const channel = (start: number) => Number.parseInt(value.slice(start, start + 2), 16) / 255;
  return rgb(channel(1), channel(3), channel(5));
}

/** Mixes a color with white. 0 keeps the color, 1 is white. */
export function tint(color: RGB, amount: number): RGB {
  const mix = (channel: number) => channel + (1 - channel) * amount;
  return rgb(mix(color.red), mix(color.green), mix(color.blue));
}

export const INK = hex('#1B2328');
export const MUTED = hex('#5A666D');
export const HAIRLINE = hex('#C3CCD1');
export const WHITE = hex('#FFFFFF');
export const PEN = hex('#1D2F6F');

/** House colors for the fictional brokerages, carriers and engineering firms. */
const HOUSE_COLORS = ['#1F3B63', '#6E2230', '#27543B', '#46386B', '#7A4314', '#24505E', '#3C4654', '#5B2C54'];

/** The same company always gets the same color. */
export function houseColorHex(company: string): string {
  let hash = 0x811c9dc5;
  for (const char of company) hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193) >>> 0;
  return HOUSE_COLORS[hash % HOUSE_COLORS.length]!;
}

export const houseColor = (company: string): RGB => hex(houseColorHex(company));
