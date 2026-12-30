/** Layout 1: a wide ledger printed from a claims system, landscape. */
import { formatDate, formatMoney, plural } from '../../../shared/format';
import { claimTotals, incurred } from '../values';
import { drawBand } from '../pdf/band';
import { hex, houseColor, INK, MUTED, tint, WHITE } from '../pdf/colors';
import { Composer, LETTER_LANDSCAPE } from '../pdf/composer';
import { drawTable } from '../pdf/table';
import { byDate, noLossesStatement } from './content';
import type { LossRunReport } from './content';

const RULE = hex('#D3DADD');

export async function renderLedger({ insured, lossRun }: LossRunReport): Promise<Uint8Array> {
  const accent = houseColor(lossRun.carrier);
  const totals = claimTotals(lossRun.claims);
  const page = await Composer.create({
    title: 'Loss run',
    author: lossRun.carrier,
    date: lossRun.valuation,
    typeface: 'sans',
    size: LETTER_LANDSCAPE,
    margins: { left: 40, right: 40, top: 36 },
    footer: `${lossRun.carrier}, policy ${lossRun.policyNumber}`,
    header: (target) => {
      target.opposite(lossRun.carrier, 'Loss Run', 33, target.style('bold', 15, accent, 18), target.style('bold', 15, INK, 18));
      target.opposite('Claims Department', 'Claims experience by policy', 51, target.style('regular', 8.5, MUTED, 12));
      target.rule(68, accent, 1.4);
      target.y = 76;
    },
  });

  const caption = page.style('regular', 7, MUTED, 10);
  const value = page.style('bold', 9.5, INK, 13);
  const details = [
    ['Insured', insured],
    ['Policy number', lossRun.policyNumber],
    ['Policy period', `${formatDate(lossRun.from, 'numeric')} to ${formatDate(lossRun.to, 'numeric')}`],
    ['Valuation date', formatDate(lossRun.valuation, 'numeric')],
  ] as const;
  const shares = [0.36, 0.2, 0.26, 0.18];
  const fill = tint(accent, 0.93);
  drawBand(page, details.map(([label, text], index) => ({ width: page.width * shares[index]!, text, style: value, fill, caption: { text: label, style: caption } })), {
    paddingX: 8, paddingY: 5,
  });
  page.y += 14;

  if (lossRun.claims.length === 0) {
    page.paragraph(noLossesStatement(lossRun, 'long'), page.style('bold', 11, INK, 15), { after: 6 });
    page.paragraph('Number of claims: 0. Total incurred: $0.', page.style('regular', 9.5, INK, 13));
    return page.finish();
  }

  drawTable(page, {
    columns: [
      { header: 'Claim No.' },
      { header: 'Date of Loss' },
      { header: 'Line' },
      { header: 'Description of Loss', wraps: true },
      { header: 'Paid', align: 'right' },
      { header: 'Reserved', align: 'right' },
      { header: 'Total Incurred', align: 'right' },
      { header: 'Status' },
    ],
    rows: byDate(lossRun.claims).map((claim) => [
      claim.number, formatDate(claim.date, 'numeric'), claim.line, claim.description,
      formatMoney(claim.paid), formatMoney(claim.reserved), formatMoney(incurred(claim)), claim.status,
    ]),
    totals: ['Total', '', '', plural(totals.count, 'claim'), formatMoney(totals.paid), formatMoney(totals.reserved), formatMoney(totals.incurred), `${totals.open} open`],
    header: page.style('bold', 8.5, WHITE, 11.5),
    body: page.style('regular', 9, INK, 12),
    total: page.style('bold', 9, INK, 12),
    headerFill: accent,
    stripe: hex('#F7F9FA'),
    rule: RULE,
    paddingX: 6,
    paddingY: 5,
  });
  page.y += 10;
  page.paragraph('Amounts are in US dollars. Total incurred is paid plus reserved.', page.style('regular', 8, MUTED, 11));
  return page.finish();
}
