import type { BBox } from '../../../shared/domain';
import type { OcrLayer } from '../../contracts';
import { toPageBox, toReadingFrame, type Box, type PageSize, type Turn } from './geometry';
import { groupIntoLines, layOutLines, type LayoutLine, type LayoutSegment, type VerticalRule } from './line-layout';
import type { RuledLine } from './page-drawing';
import { tidyText, type PageText } from './page-text';

export type OcrPage = OcrLayer['pages'][number];

/** Text of one cell, with its box as fractions of the page. */
export interface PlacedSegment {
  text: string;
  bbox: BBox;
}

/** Lines of a page with a text layer: first the main reading direction, then text set at other angles. */
export function placeNativeLines(text: PageText, rules: RuledLine[], page: PageSize): PlacedSegment[][] {
  const lines = text.byTurn.flatMap(({ turn, runs }) =>
    layOutLines(runs, verticalRules(rules, turn, page)).map((line) => placeLine(line, turn, page)),
  );
  const stamps = text.slanted.map(({ text: words, box }) => [{ text: words, bbox: toFractions(box, page) }]);
  return [...lines, ...stamps];
}

function placeLine(line: LayoutLine, turn: Turn, page: PageSize): PlacedSegment[] {
  return line.segments.map((segment) => ({
    text: segment.text,
    bbox: toFractions(toPageBox(turn, page, { x0: segment.x0, y0: segment.top, x1: segment.x1, y1: segment.bottom }), page),
  }));
}

function verticalRules(rules: RuledLine[], turn: Turn, page: PageSize): VerticalRule[] {
  return rules.flatMap((rule) => {
    const [ax, ay] = toReadingFrame(turn, page, rule.x0, rule.y0);
    const [bx, by] = toReadingFrame(turn, page, rule.x1, rule.y1);
    const isVertical = Math.abs(ay - by) > Math.abs(ax - bx);
    return isVertical ? [{ x: (ax + bx) / 2, top: Math.min(ay, by), bottom: Math.max(ay, by) }] : [];
  });
}

/**
 * Lines of a scanned page. Recognition engines report columns as separate
 * lines, so lines at the same height are put back side by side.
 */
export function placeOcrLines(ocrPage: OcrPage): PlacedSegment[][] {
  const lines = ocrPage.lines.flatMap((line) => {
    const parts = (line.segments?.length ? line.segments : [line])
      .map(({ text, bbox }) => ({ text: tidyText(text), bbox: bbox.map(toFraction) as BBox }))
      .filter(({ text }) => !isDirt(text, line.confidence));
    if (parts.length === 0) return [];
    const [x0, top, x1, bottom] = line.bbox;
    return [{ text: tidyText(line.text), x0, x1, top, bottom, parts }];
  });
  return groupIntoLines<LayoutSegment & { parts: PlacedSegment[] }>(lines).map((line) => line.flatMap((part) => part.parts));
}

/** Specks and rules are recognized as punctuation or as short words such as "eee". Numbers are always kept. */
function isDirt(text: string, confidence: number): boolean {
  return !/[\p{L}\p{N}]/u.test(text) || (confidence < 0.4 && text.length < 5 && !/\d/.test(text));
}

function toFraction(value: number): number {
  return Math.round(Math.min(1, Math.max(0, value)) * 10_000) / 10_000;
}

function toFractions(box: Box, page: PageSize): BBox {
  return [toFraction(box.x0 / page.width), toFraction(box.y0 / page.height), toFraction(box.x1 / page.width), toFraction(box.y1 / page.height)];
}
