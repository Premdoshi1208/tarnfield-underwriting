import type { BBox, PageInfo, ParsedDocument, TextLine, TextQuality } from '../../../shared/domain';
import type { PlacedSegment } from './place-lines';

export interface PageLayout {
  info: PageInfo;
  /** `damaged` pages could not be opened at all. */
  quality: TextQuality | 'damaged';
  lines: PlacedSegment[][];
}

/** Separates cells in canonical text, so columns stay visible to models and people. */
const CELL_SEPARATOR = '   ';
const PAGE_SEPARATOR = '\n\f\n';

/** Writes the canonical text and records where every line and cell stands in it. */
export function assemble(pages: PageLayout[]): ParsedDocument {
  const lines: TextLine[] = [];
  let offset = 0;
  const pageTexts = pages.map(({ info, lines: pageLines }, pageIndex) => {
    if (pageIndex > 0) offset += PAGE_SEPARATOR.length;
    const lineTexts = pageLines.map((segments, lineIndex) => {
      if (lineIndex > 0) offset += 1;
      const text = segments.map((segment) => segment.text).join(CELL_SEPARATOR);
      const start = offset;
      const placed = segments.map(({ text: words, bbox }, index) => {
        if (index > 0) offset += CELL_SEPARATOR.length;
        const segmentStart = offset;
        offset += words.length;
        return { text: words, start: segmentStart, end: offset, bbox };
      });
      const bbox = hull(segments.map((segment) => segment.bbox));
      lines.push({ id: `p${info.page}-l${lineIndex + 1}`, page: info.page, text, start, end: offset, bbox, segments: placed });
      return text;
    });
    return lineTexts.join('\n');
  });
  return { text: pageTexts.join(PAGE_SEPARATOR), ...describeQuality(pages), pages: pages.map((page) => page.info), lines };
}

function describeQuality(pages: PageLayout[]): Pick<ParsedDocument, 'quality' | 'warnings'> {
  const numbersOf = (quality: PageLayout['quality']) => pages.filter((page) => page.quality === quality).map((page) => page.info.page);
  const [pictures, scans, damaged] = [numbersOf('unreadable'), numbersOf('ocr'), numbersOf('damaged')];
  const warnings: string[] = [];
  if (pictures.length > 0) warnings.push(`${pageList(pictures)} ${pictures.length === 1 ? 'is a picture' : 'are pictures'} without readable text. Ask for a digital copy or check the original.`);
  if (damaged.length > 0) warnings.push(`${pageList(damaged)} ${damaged.length === 1 ? 'is' : 'are'} damaged and could not be read. Ask for a new copy.`);
  if (scans.length > 0) warnings.push(`${pageList(scans)} ${scans.length === 1 ? 'was' : 'were'} read from a scan. Check values against the original.`);

  const isBlank = pages.every((page) => page.lines.length === 0);
  if (warnings.length === 0 && isBlank) warnings.push('No text was found in this PDF. Its pages look blank.');
  const isIncomplete = isBlank || pictures.length > 0 || damaged.length > 0;
  return { quality: isIncomplete ? 'unreadable' : scans.length > 0 ? 'ocr' : 'native', warnings };
}

function hull(boxes: BBox[]): BBox {
  return [
    Math.min(...boxes.map((box) => box[0])),
    Math.min(...boxes.map((box) => box[1])),
    Math.max(...boxes.map((box) => box[2])),
    Math.max(...boxes.map((box) => box[3])),
  ];
}

/** "Page 2", "Pages 1 and 3", "Pages 1, 3 and 4". */
function pageList(numbers: number[]): string {
  if (numbers.length === 1) return `Page ${numbers[0]}`;
  return `Pages ${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1)}`;
}
