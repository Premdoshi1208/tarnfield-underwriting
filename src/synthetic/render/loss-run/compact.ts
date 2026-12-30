/** Layout 3: a dense system printout in a typewriter face. */
import { formatDate } from '../../../shared/format';
import { claimTotals, incurred } from '../values';
import { INK, MUTED, hex } from '../pdf/colors';
import { Composer } from '../pdf/composer';
import { drawTable } from '../pdf/table';
import { byDate, noLossesStatement } from './content';
import type { LossRunReport } from './content';

const number = (value: number): string => value.toLocaleString('en-US');

export async function renderCompact({ insured, lossRun }: LossRunReport): Promise<Uint8Array> {
  const totals = claimTotals(lossRun.claims);
  const page = await Composer.create({
    title: 'Loss experience report',
    author: lossRun.carrier,
    date: lossRun.valuation,
    typeface: 'mono',
    margins: { left: 34, right: 34, top: 36 },
    footer: lossRun.policyNumber,
    header: (target) => {
      target.opposite(lossRun.carrier.toUpperCase(), 'LOSS EXPERIENCE', 34, target.style('bold', 10, INK, 13));
      target.rule(50, INK, 0.8);
      target.y = 55;
    },
  });
  const text = page.style('regular', 8.5, INK, 12);
  const lines = [
    ['INSURED', insured],
    ['POLICY', lossRun.policyNumber],
    ['TERM', `${formatDate(lossRun.from, 'numeric')} - ${formatDate(lossRun.to, 'numeric')}`],
    ['VALUED', formatDate(lossRun.valuation, 'numeric')],
  ] as const;
  for (const [label, value] of lines) {
    page.text(label, page.left, page.y, page.style('regular', 8.5, MUTED, 12));
    page.paragraph(value, page.style('bold', 8.5, INK, 12), { x: page.left + 62 });
  }
  page.y += 6;

  if (lossRun.claims.length === 0) {
    page.rule();
    page.y += 6;
    page.paragraph('*** NO CLAIMS ON FILE ***', page.style('bold', 9, INK, 14));
    page.paragraph(noLossesStatement(lossRun, 'numeric'), text);
    return page.finish();
  }

  drawTable(page, {
    columns: [
      { header: 'CLM #' },
      { header: 'DOL' },
      { header: 'LOB', wraps: true },
      { header: 'LOSS DESC', wraps: true },
      { header: 'PD', align: 'right' },
      { header: 'O/S RSV', align: 'right' },
      { header: 'TOT INC', align: 'right' },
      { header: 'STAT' },
    ],
    rows: byDate(lossRun.claims).map((claim) => [
      claim.number, formatDate(claim.date, 'numeric'), claim.line, claim.description,
      number(claim.paid), number(claim.reserved), number(incurred(claim)), claim.status,
    ]),
    totals: ['TOTALS', '', '', `${totals.count} CLM, ${totals.open} OPEN`, number(totals.paid), number(totals.reserved), number(totals.incurred), ''],
    header: page.style('bold', 7.5, INK, 10),
    body: page.style('regular', 7.5, INK, 10),
    total: page.style('bold', 7.5, INK, 10),
    rule: hex('#AEB7BC'),
    paddingX: 3.5,
    paddingY: 2.5,
  });
  page.y += 6;
  page.paragraph('AMOUNTS IN USD. TOT INC = PD + O/S RSV.', page.style('regular', 7.5, MUTED, 10));
  return page.finish();
}
