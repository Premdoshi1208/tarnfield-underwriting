import { houseColor, INK, MUTED, WHITE, hex } from '../pdf/colors';
import { Composer, LEGAL_LANDSCAPE, LETTER_LANDSCAPE } from '../pdf/composer';
import { drawTable, naturalWidth } from '../pdf/table';
import type { TableSpec } from '../pdf/table';
import { printedCell } from './columns';
import type { ScheduleSheet } from './sheet';

const FONT_SIZES = [8.5, 8, 7.5, 7, 6.5] as const;

export async function renderSchedulePdf(sheet: ScheduleSheet): Promise<Uint8Array> {
  const accent = houseColor(sheet.broker);
  const [title = '', ...subtitles] = sheet.titles;
  const page = await Composer.create({
    title,
    author: sheet.broker,
    date: sheet.date,
    typeface: 'sans',
    size: sheet.layout === 'compact' ? LETTER_LANDSCAPE : LEGAL_LANDSCAPE,
    margins: { left: 30, right: 30, top: 32 },
    footer: sheet.broker,
    header: (target) => {
      target.opposite(title, sheet.broker, 30, target.style('bold', 14, accent, 18), target.style('regular', 9, MUTED, 18), 0.72);
      target.y = 50;
      for (const line of subtitles) target.paragraph(line, target.style('regular', 9, INK, 12));
      target.y += 8;
    },
  });

  const spec = (size: number): TableSpec => ({
    columns: sheet.columns.map(({ header, kind }) => ({ header, align: kind === 'text' ? 'left' : 'right', wraps: kind === 'text' })),
    rows: sheet.rows.map((row) => row.map((value, index) => printedCell(value, sheet.columns[index]!.kind))),
    totals: sheet.totals.map((value, index) => printedCell(value, sheet.columns[index]!.kind)),
    header: page.style('bold', size, WHITE, size * 1.25),
    body: page.style('regular', size, INK, size * 1.35),
    total: page.style('bold', size, INK, size * 1.35),
    headerFill: accent,
    stripe: hex('#F6F8F9'),
    rule: hex('#CFD7DB'),
    paddingX: 4,
    paddingY: 4,
  });
  const size = FONT_SIZES.find((candidate) => naturalWidth(page, spec(candidate)) <= page.width) ?? FONT_SIZES[FONT_SIZES.length - 1]!;
  drawTable(page, spec(size));

  page.y += 10;
  for (const note of sheet.notes) page.paragraph(note, page.style('regular', 8, MUTED, 11.5));
  return page.finish();
}
