/** Sections 1 to 3: what was submitted, what is insured and what has gone wrong before. */
import type { Analysis, ClaimRow, FactKey, LocationRow, LossStats, PolicySyncState, SubmissionDetail } from '../../../shared/domain';
import { formatDate, formatMoney, plural } from '../../../shared/format';
import { personName } from '../../../shared/people';
import { STATUS_LABEL } from '../../../shared/workflow';
import { claimIncurred, locationName, locationValue } from '../../analysis';
import { isOpenClaim } from '../../analysis/losses';
import { LOCATION_FIELD_LABEL, formatInstant } from '../labels';
import type { Block, Cell, Flow } from '../pdf/flow';
import { STYLE } from '../pdf/theme';
import { TIE } from '../pdf/typesetter';
import { ALERT, SECTION, amount, claimsOf, definitions, factFor, factText, fieldLabel, muted, sentenceList, strong, unvalued, warning } from './context';
import type { DecisionReportInput } from './context';
import { sourceLabels } from './sources';

const LABEL_WIDTH = 84;

export function submissionSection(flow: Flow, { detail }: DecisionReportInput): void {
  const { summary, analysis } = detail;
  const value = (key: FactKey): Cell => {
    const fact = factFor(detail, key);
    if (!fact) return muted(analysis ? 'Not provided' : 'Not read yet');
    return fact.value === null ? muted('Not provided') : factText(fact);
  };
  const joined = (first: FactKey, second: FactKey, join: (a: string, b: string) => string): Cell => {
    const [a, b] = [factFor(detail, first), factFor(detail, second)];
    return a && b && a.value !== null && b.value !== null ? join(factText(a), factText(b)) : a && a.value !== null ? factText(a) : value(second);
  };
  const pairs: Array<[string, Cell]> = [
    ['Named insured', factFor(detail, 'named_insured') ? value('named_insured') : summary.insured],
    ['Reference', summary.id],
    ['Class of business', analysis?.businessClass?.label ?? summary.industry ?? muted('Not provided')],
    ['Entity type', value('entity_type')],
    ['Year established', value('year_established')],
    ['Employees', value('employees')],
    ['Annual revenue', value('annual_revenue')],
    ['NAICS code', value('naics')],
    ['Coverage requested', summary.coverageLines.join(', ') || muted('Not provided')],
    ['Requested term', joined('effective_date', 'expiration_date', (from, to) => `${from} to ${to}`)],
    ['Liability limits', joined('gl_each_occurrence', 'gl_general_aggregate', (each, total) => `${each} each occurrence, ${total} aggregate`)],
    ['Property deductible', value('property_deductible')],
    ['Current carrier', value('current_carrier')],
    ['Application signed', value('application_signed_date')],
    ['Broker', summary.broker.company],
    ['Broker contact', [summary.broker.contact, summary.broker.email].filter(Boolean).join(', ') || muted('Not provided')],
    ['Assistant', personName(summary.assistantId)],
    ['Underwriter', personName(summary.underwriterId)],
    ['Received', formatInstant(summary.receivedAt)],
    ['First response', summary.firstResponseAt ? formatInstant(summary.firstResponseAt) : [muted('None yet'), { text: `Due ${formatInstant(summary.dueAt)}`, style: STYLE.detail }]],
    ['Status', STATUS_LABEL[summary.status]],
    ['Prepared', analysis ? `Version ${analysis.version}, ${formatInstant(analysis.createdAt)}` : muted('Not prepared yet')],
  ];

  flow.section(SECTION.submission, 'Submission');
  flow.table({
    columns: [{ width: LABEL_WIDTH }, { width: 174 }, { width: LABEL_WIDTH }, { width: 174 }],
    rows: Array.from({ length: Math.ceil(pairs.length / 2) }, (_, row) => pairs.slice(row * 2, row * 2 + 2).flatMap(([name, content]) => [fieldLabel(name, STYLE.cell), content])),
  });
  if (analysis) {
    const hazards = analysis.facts.filter((fact) => fact.group === 'hazards').map((fact): [string, Cell] => [fact.label, fact.value === null ? muted('Not provided') : factText(fact)]);
    definitions(
      flow,
      [['Mailing address', value('mailing_address')], ['Operations', value('business_description')], ...hazards, ['Policy system', policyRecord(detail.policySync)]],
      { style: STYLE.cell, labelWidth: LABEL_WIDTH },
    );
  }
  if (detail.stale.isStale) flow.text(`The analysis in this report is out of date. ${detail.stale.reason ?? ''}`.trim(), ALERT);
  if (analysis && analysis.status !== 'complete') flow.text('Some preparation steps failed, so parts of this report may be empty. Check the documents directly.', ALERT);
  corrections(flow, detail);
}

function policyRecord({ status, externalId, lastAttemptAt }: PolicySyncState): Cell {
  const when = lastAttemptAt ? formatInstant(lastAttemptAt) : 'an unknown date';
  switch (status) {
    case 'not_synced': return muted('Not sent');
    case 'synced': return `Record ${externalId ?? 'without a number'}, sent ${when}`;
    case 'out_of_date': return warning(`Record ${externalId ?? 'without a number'} is out of date. This submission changed after it was sent.`);
    case 'failed': return warning(`${externalId ? `Record ${externalId} is out of date` : 'Not recorded'}. The last attempt failed on ${when}.`);
  }
}

function corrections(flow: Flow, { corrections: items, analysis }: SubmissionDetail): void {
  if (items.length === 0) return;
  flow.subsection('Values corrected by people');
  flow.table({
    columns: [{ header: 'Value', width: 96 }, { header: 'Was', width: 92 }, { header: 'Now', width: 92 }, { header: 'Reason and person', width: 236 }],
    rows: items.map((item) => [
      strong(analysis?.facts.find((fact) => fact.id === item.factId)?.label ?? scheduleCell(item.factId, analysis) ?? item.factId),
      muted(item.previousDisplay), item.newDisplay,
      [{ text: item.reason }, { text: `${item.byName}, ${formatInstant(item.at)}`, style: STYLE.detail, gap: 1 }],
    ]),
  });
}

/** Cells of the schedule are addressed as "loc-2.sprinklers". Null for any other value. */
function scheduleCell(factId: string, analysis: Analysis | null): string | null {
  const dot = factId.lastIndexOf('.');
  const location = analysis?.locations.find((row) => row.id === factId.slice(0, dot));
  const label = LOCATION_FIELD_LABEL[factId.slice(dot + 1)];
  return location && label ? `${label}, ${locationName(location)}` : null;
}

// ---- Exposure -----------------------------------------------------------------

const SPRINKLERS: Record<NonNullable<LocationRow['sprinklers']>, Cell> = { full: 'Full', partial: warning('Partial'), none: warning('None') };

export function exposureSection(flow: Flow, { detail }: DecisionReportInput): void {
  const { analysis } = detail;
  flow.section(SECTION.exposure, 'Exposure by location');
  if (!analysis || analysis.locations.length === 0) {
    flow.text('No schedule of locations is available.');
    return;
  }
  const { totals } = analysis;
  const comparison = compareTotals(totals.declaredTiv, totals.scheduleTiv);
  flow.introduction(comparison.text, comparison.agrees ? STYLE.body : ALERT);
  if (totals.scheduleStatedTiv !== null && totals.scheduleTiv !== null && !sameAmount(totals.scheduleStatedTiv, totals.scheduleTiv)) {
    flow.introduction(`The schedule prints a total of ${formatMoney(totals.scheduleStatedTiv)}. Its rows add up to ${formatMoney(totals.scheduleTiv)}, and that sum is used here.`, ALERT);
  }
  const unstated = unvalued(analysis).locations;
  if (unstated > 0 && totals.scheduleTiv !== null) flow.introduction(`${plural(unstated, 'location has', 'locations have')} no value on the schedule, so the total below is incomplete.`, ALERT);
  const corrected = new Set(detail.corrections.filter((item) => item.at <= analysis.createdAt && scheduleCell(item.factId, analysis)).map((item) => item.factId)).size;
  if (corrected > 0) flow.introduction(`${plural(corrected, 'value')} in this table ${corrected === 1 ? 'was' : 'were'} corrected by a person. Section ${SECTION.submission} shows what the schedule says.`, STYLE.note);
  flow.table({
    columns: [
      { header: 'No.', width: 24 }, { header: 'Location', width: 138 }, { header: 'Construction', width: 88 }, { header: 'Sprinklers', width: 50 },
      ...['Building', 'Contents', 'Business income', 'Total'].map((header) => ({ header, width: 54, align: 'right' as const, oneLine: true })),
    ],
    rows: analysis.locations.map((l) => {
      const value = locationValue(l);
      return [
        String(l.number), place(l), construction(l), l.sprinklers ? SPRINKLERS[l.sprinklers] : warning('Not stated'),
        amount(l.building), amount(l.contents), amount(l.businessIncome), value === null ? warning('Not stated') : strong(formatMoney(value)),
      ];
    }),
    total: ['', plural(analysis.locations.length, 'location'), '', '', amount(totals.building), amount(totals.contents), amount(totals.businessIncome), amount(totals.scheduleTiv)],
  });
}

function place(l: LocationRow): Block[] {
  const detail = (text: string): Block => ({ text, style: STYLE.detail });
  const locality = [l.city, [l.state, l.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const street = l.address ?? '';
  const site = [l.occupancy, l.coastMiles === null ? null : `${plural(l.coastMiles, 'mile')} from the coast`, l.floodZone && ['Flood', 'zone', l.floodZone].join(TIE)].filter(Boolean).join('. ');
  return [
    strong(l.name ?? `Location ${l.number}`), detail(street),
    // Some schedules put the whole address in one column.
    detail(l.city && street.includes(l.city) ? '' : locality),
    detail(site && `${site}.`),
  ];
}

function construction(l: LocationRow): Cell {
  const building = [l.isoClass && `ISO class ${l.isoClass}`, l.yearBuilt && `Built ${l.yearBuilt}`, l.stories && plural(l.stories, 'story', 'stories')].filter(Boolean).join('. ');
  return [l.construction ? { text: l.construction } : warning('Not stated'), { text: building && `${building}.`, style: STYLE.detail }];
}

/** Cents are not printed, so a difference in cents would read as "a difference of $0". */
const sameAmount = (a: number, b: number) => formatMoney(a) === formatMoney(b);

function compareTotals(declared: number | null, schedule: number | null): { agrees: boolean; text: string } {
  if (declared === null && schedule === null) return { agrees: false, text: 'Neither the application nor the schedule states any values.' };
  if (declared === null) return { agrees: true, text: 'The application does not state a total insured value, so there is nothing to compare the schedule with.' };
  if (schedule === null) return { agrees: false, text: `The application declares ${formatMoney(declared)}. The schedule states no values to confirm it.` };
  if (sameAmount(declared, schedule)) return { agrees: true, text: `The application declares ${formatMoney(declared)}, the same as the schedule.` };
  return { agrees: false, text: `The application declares ${formatMoney(declared)}. The schedule adds up to ${formatMoney(schedule)}, a difference of ${formatMoney(Math.abs(declared - schedule))}.` };
}

// ---- Losses ----------------------------------------------------------------------

export function lossesSection(flow: Flow, { detail }: DecisionReportInput): void {
  flow.section(SECTION.losses, 'Loss history');
  const { analysis } = detail;
  if (!analysis || (analysis.losses.periods.length === 0 && analysis.losses.claims.length === 0)) {
    flow.text('No loss runs are available.');
    return;
  }
  const { periods, stats } = analysis.losses;
  flow.introduction(lossSummary(stats));
  if (stats.gaps.length > 0) flow.introduction(`Not covered by any loss run: ${sentenceList(stats.gaps.map((gap) => gap.label))}.`, ALERT);
  claims(flow, analysis);
  if (periods.length === 0) return;
  flow.subsection('Loss runs supplied');
  flow.table({
    columns: [{ header: 'Carrier', width: 112 }, { header: 'Policy', width: 82 }, { header: 'Period covered', width: 126 }, { header: 'Valued on', width: 62 }, { header: 'Found in', width: 134 }],
    rows: periods.map((period) => [
      strong(period.carrier ?? 'Not stated'), period.policyNumber ?? muted('Not stated'),
      `${formatDate(period.from, 'short')} to ${formatDate(period.to, 'short')}`, formatDate(period.valuationDate, 'short'), sourceLabels([period.source]).join(),
    ]),
  });
}

function lossSummary(stats: LossStats): string {
  const recent = stats.fiveYearCount > 0
    ? `${plural(stats.fiveYearCount, 'claim')} in the last five years, ${formatMoney(stats.fiveYearIncurred)} incurred.`
    : stats.gaps.length > 0 ? 'The loss runs supplied show no claims in the last five years.' : 'No claims in the last five years.';
  const others = stats.claimCount - stats.fiveYearCount;
  return [
    recent,
    others > 0 ? `${plural(others, 'claim in the table is older or has', 'claims in the table are older or have')} no date.` : '',
    stats.openCount > 0 ? `${plural(stats.openCount, 'claim is', 'claims are')} open with ${formatMoney(stats.openReserve)} reserved.` : stats.claimCount > 0 ? 'None are open.' : '',
    `Loss runs cover ${stats.yearsCovered >= 5 ? 'all' : `${stats.yearsCovered} of the`} 5 years before the effective date.`,
  ].filter(Boolean).join(' ');
}

const claimStatus = (claim: ClaimRow): Cell => {
  const open = isOpenClaim(claim);
  return open === null ? muted('Not stated') : open ? warning('Open') : 'Closed';
};

function claims(flow: Flow, analysis: Analysis): void {
  const rows = claimsOf(analysis);
  if (rows.length === 0) return;
  const sum = (pick: (claim: ClaimRow) => number | null) => amount(rows.reduce((total, claim) => total + (pick(claim) ?? 0), 0));
  if (rows.length < analysis.losses.claims.length) {
    flow.introduction('The loss runs print some claims more than once. Each is listed once here. Coverage lines of one claim are added up, and the latest valuation replaces earlier ones.', STYLE.note);
  }
  const unstated = unvalued(analysis).claims;
  if (unstated > 0) flow.introduction(`${plural(unstated, 'claim has', 'claims have')} no amount on the loss run, so the totals below are incomplete.`, ALERT);
  flow.table({
    columns: [
      { header: 'Claim', width: 82 }, { header: 'Date of loss', width: 60 }, { header: 'Description', width: 165 }, { header: 'Status', width: 50 },
      ...['Paid', 'Reserved', 'Incurred'].map((header) => ({ header, width: 53, align: 'right' as const, oneLine: true })),
    ],
    rows: rows.map((claim) => [
      strong(claim.claimNumber ?? 'No number'), formatDate(claim.dateOfLoss, 'short'),
      [
        { text: claim.description ?? 'No description' },
        { text: [claim.line, claim.carrier].filter(Boolean).join(', '), style: STYLE.detail },
        ...(claim.verified ? [] : [{ ...warning('Not matched to the printed line. Check the document.'), style: STYLE.detail }]),
      ],
      claimStatus(claim), amount(claim.paid), amount(claim.reserved), amount(claimIncurred(claim)),
    ]),
    total: ['', '', plural(rows.length, 'claim'), '', sum((c) => c.paid), sum((c) => c.reserved), sum(claimIncurred)],
  });
}
