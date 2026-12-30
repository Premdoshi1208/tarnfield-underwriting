/** Layout 2: a letter-style statement that lists the claims of each annual term separately. */
import { formatDate, formatMoney } from '../../../shared/format';
import { claimTotals, incurred } from '../values';
import { hex, houseColor, INK, MUTED } from '../pdf/colors';
import { Composer } from '../pdf/composer';
import { columnWidths, drawTable, openingHeight } from '../pdf/table';
import type { TableColumn, TableSpec } from '../pdf/table';
import type { ScenarioClaim } from '../../types';
import { noLossesStatement, policyTerms } from './content';
import type { LossRunReport, PolicyTerm } from './content';

const RULE = hex('#B9C2C7');
const COLUMNS: TableColumn[] = [
  { header: 'Claim' },
  { header: 'Occurred' },
  { header: 'Coverage', maxWidth: 46 },
  { header: 'Cause and description', wraps: true },
  { header: 'Payments', align: 'right' },
  { header: 'Outstanding', align: 'right' },
  { header: 'Incurred', align: 'right' },
  { header: 'Position' },
];

export async function renderStatement({ insured, lossRun }: LossRunReport): Promise<Uint8Array> {
  const accent = houseColor(lossRun.carrier);
  const totals = claimTotals(lossRun.claims);
  const page = await Composer.create({
    title: 'Statement of loss experience',
    author: lossRun.carrier,
    date: lossRun.valuation,
    typeface: 'serif',
    margins: { left: 54, right: 54, top: 46 },
    footer: `Policy ${lossRun.policyNumber}`,
    header: (target, pageNumber) => {
      const centered = { align: 'center', width: target.width } as const;
      if (pageNumber > 1) {
        target.text(`${lossRun.carrier}, statement of loss experience`, target.left, 34, target.style('italic', 9, MUTED, 12), centered);
        target.y = 56;
        return;
      }
      target.text(lossRun.carrier, target.left, 44, target.style('bold', 21, accent, 26), centered);
      target.text('Claims Department', target.left, 70, target.style('italic', 11, MUTED, 14), centered);
      target.rule(91, accent, 0.8);
      target.y = 106;
    },
  });
  const text = page.style('regular', 10.5, INK, 14.5);

  page.paragraph('Statement of Loss Experience', page.style('bold', 14, INK, 20), { after: 4 });
  const details = [
    ['Named insured', insured],
    ['Policy number', lossRun.policyNumber],
    ['Policy period', `${formatDate(lossRun.from)} to ${formatDate(lossRun.to)}`],
    ['Losses valued as of', formatDate(lossRun.valuation)],
  ] as const;
  for (const [label, value] of details) {
    page.text(label, page.left, page.y, page.style('regular', 10.5, MUTED, 15.5));
    page.paragraph(value, page.style('bold', 10.5, INK, 15.5), { x: page.left + 118 });
  }
  page.y += 8;

  if (lossRun.claims.length === 0) {
    page.paragraph(noLossesStatement(lossRun, 'long'), text, { after: 8 });
    page.paragraph('This statement is issued at the request of the insured and reflects our records on the valuation date.', text);
    return page.finish();
  }

  page.paragraph('The claims reported to us under this policy are listed below by annual term. Amounts are in US dollars.', text, { after: 6 });
  const widths = columnWidths(page, claimTable(page, lossRun.claims));
  for (const term of policyTerms(lossRun)) drawTerm(page, term, widths);

  page.reserve(60);
  page.y += 14;
  page.rule(page.y, INK, 0.8);
  page.y += 6;
  page.paragraph(
    `All terms: ${totals.count} ${totals.count === 1 ? 'claim' : 'claims'}, payments ${formatMoney(totals.paid)}, outstanding ${formatMoney(totals.reserved)}, total incurred ${formatMoney(totals.incurred)}.`,
    page.style('bold', 10.5, INK, 14.5),
  );
  return page.finish();
}

function drawTerm(page: Composer, term: PolicyTerm, widths: readonly number[]): void {
  const heading = page.style('bold', 11, INK, 16);
  const table = { ...claimTable(page, term.claims), widths };
  page.reserve(12 + heading.leading + (term.claims.length > 0 ? openingHeight(page, table, widths) : 16));
  page.y += 12;
  page.paragraph(`Policy term ${formatDate(term.from)} to ${formatDate(term.to)}`, heading);
  if (term.claims.length > 0) drawTable(page, table);
  else page.paragraph('No claims reported for this term.', page.style('italic', 10, INK, 16));
}

function claimTable(page: Composer, claims: readonly ScenarioClaim[]): TableSpec {
  const totals = claimTotals(claims);
  return {
    columns: COLUMNS,
    rows: claims.map((claim) => [
      claim.number, formatDate(claim.date, 'short'), claim.line, claim.description,
      formatMoney(claim.paid), formatMoney(claim.reserved), formatMoney(incurred(claim)), claim.status,
    ]),
    totals: claims.length > 1 ? ['Term total', '', '', '', formatMoney(totals.paid), formatMoney(totals.reserved), formatMoney(totals.incurred), ''] : undefined,
    header: page.style('italic', 9, MUTED, 12),
    body: page.style('regular', 9.5, INK, 12.5),
    total: page.style('bold', 9.5, INK, 12.5),
    rule: RULE,
    paddingX: 4,
    paddingY: 3.5,
  };
}
