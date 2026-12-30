/** Layout 1: Tarnfield's own application, form TCI-100. Numbered sections and a label and value grid. */
import type { FactKey } from '../../../shared/domain';
import { drawBand } from '../pdf/band';
import type { BandCell } from '../pdf/band';
import { hex, INK, MUTED, PEN, HAIRLINE, WHITE } from '../pdf/colors';
import { Composer } from '../pdf/composer';
import type { ApplicationAnswers, HazardKey } from './answers';
import type { ApplicationForm } from './index';

const PINE = hex('#17454D');
const LAKE = hex('#7FB0B2');
const LABEL_FILL = hex('#EFF4F5');
const LABEL_WIDTH = 112;

const HAZARD_LABEL: Record<HazardKey, string> = {
  refrigeration_protection: 'Refrigerant leak detection, automatic shut-off and maintenance contract',
  insulated_panels: 'Insulated panels: core material and fire rating',
  dust_collection: 'Dust collection, spark detection and cleaning schedule',
  liquor_receipts_percent: 'Alcohol sales as a share of receipts',
  swimming_pools: 'Swimming pools and supervision',
  products_critical_use: 'Products used in aircraft, medical implants, or vehicle braking or steering',
  water_damage_remediation: 'Repairs and leak detection after water damage',
};

const STATEMENTS = [
  'The applicant states that the answers in this application, the schedule of values and any supplement are true and complete to the best of its knowledge.',
  'The applicant will tell Tarnfield in writing about any change to these answers before coverage begins. Tarnfield may change or withdraw a quotation when the facts change.',
  'Tarnfield may ask for more information, arrange a survey of any location and contact the current and prior carriers about loss history.',
  'Signing this application does not bind the applicant to buy the insurance or Tarnfield to provide it. Coverage begins only when Tarnfield confirms it in writing.',
];

type GridField = readonly [label: string, value: string];

export async function renderTarnfieldForm({ answers, date, revised }: ApplicationForm): Promise<Uint8Array> {
  const { field } = answers;
  const page = await Composer.create({
    title: 'Commercial insurance application TCI-100',
    author: field.broker_company,
    date,
    typeface: 'sans',
    footer: 'Form TCI-100 (10/26)',
    header: (target, pageNumber) => (pageNumber === 1 ? drawMasthead(target, revised) : drawRunningHead(target, field.named_insured)),
  });
  const body = page.style('regular', 8, MUTED, 11);

  let sectionNumber = 0;
  const section = (title: string) => {
    sectionNumber += 1;
    page.reserve(64);
    page.y += 9;
    page.rect(page.left, page.y, page.width, 17, { fill: PINE });
    page.text(`${sectionNumber}. ${title}`, page.left + 6, page.y + 2, page.style('bold', 9, WHITE, 13));
    page.y += 17;
  };
  const row = (...fields: GridField[]) => drawGridRow(page, fields);
  const get = (label: string, key: FactKey): GridField => [label, field[key]];

  page.paragraph('Attach a schedule of values that lists every location, and carrier loss runs for the last five years. All amounts are in US dollars.', body);

  section('Applicant');
  row(get('Named insured', 'named_insured'));
  row(get('Mailing address', 'mailing_address'));
  row(get('Legal entity', 'entity_type'), get('Year established', 'year_established'));
  row(['Industry', answers.industry], get('NAICS code', 'naics'));
  row(get('Contact name and title', 'insured_contact'));

  section('Producer');
  row(get('Brokerage', 'broker_company'));
  row(get('Producer contact', 'broker_contact'), ['Office', answers.brokerCity]);
  row(get('Email', 'broker_email'));

  section('Coverage requested');
  row(get('Lines of coverage', 'coverage_lines'));
  row(get('Proposed effective date', 'effective_date'), get('Proposed expiration date', 'expiration_date'));
  row(get('Property valuation', 'property_valuation'), get('Property deductible', 'property_deductible'));
  row(get('GL each occurrence', 'gl_each_occurrence'), get('GL general aggregate', 'gl_general_aggregate'));
  row(get('Current carrier', 'current_carrier'));

  section('Business operations');
  row(get('Description of operations', 'business_description'));
  row(get('Annual revenue', 'annual_revenue'), get('Annual payroll', 'annual_payroll'));
  row(get('Number of employees', 'employees'));

  section('Property to be insured');
  row(get('Number of locations', 'declared_location_count'), get('Total insured value', 'declared_tiv'));
  row(get('Automatic sprinklers', 'declared_sprinklers'));
  row(get('Burglar and fire alarm', 'declared_alarm'));

  if (page.pageNumber === 1) page.newPage();
  if (answers.hazards.length > 0) {
    section('Class-specific information');
    for (const { key, answer } of answers.hazards) row([HAZARD_LABEL[key], answer]);
  }

  section('Loss history');
  row(get('Losses in the last five years', 'declared_losses'));
  row(get('Claims open today', 'declared_open_claims'));

  section('Applicant statement and signature');
  page.y += 7;
  for (const statement of STATEMENTS) page.paragraph(statement, page.style('regular', 8.8, INK, 12), { after: 5 });
  page.y += 3;
  page.reserve(70);
  drawSignature(page, answers);
  return page.finish();
}

function drawGridRow(page: Composer, fields: readonly GridField[]): void {
  const label = page.style('regular', 8, MUTED, 12);
  const value = page.style('regular', 9.2, INK, 12);
  const width = page.width / fields.length;
  drawBand(page, fields.flatMap(([name, text]): BandCell[] => [
    { width: LABEL_WIDTH, text: name, style: label, fill: LABEL_FILL },
    { width: width - LABEL_WIDTH, text, style: value },
  ]), { border: HAIRLINE });
}

function drawSignature(page: Composer, answers: ApplicationAnswers): void {
  const label = page.style('regular', 8, MUTED, 20);
  const value = page.style('regular', 9.2, INK, 20);
  const dateWidth = 100;
  const signatureWidth = page.width - LABEL_WIDTH * 2 - dateWidth + 30;
  drawBand(page, [
    { width: LABEL_WIDTH, text: 'Applicant signature', style: label, fill: LABEL_FILL },
    { width: signatureWidth, text: answers.signed ? answers.signer : '', style: page.style('signature', 15, PEN, 20) },
    { width: LABEL_WIDTH - 30, text: 'Date signed', style: label, fill: LABEL_FILL },
    { width: dateWidth, text: answers.field.application_signed_date, style: value },
  ], { border: HAIRLINE });
  drawGridRow(page, [['Printed name', answers.signer]]);
}

function drawMasthead(page: Composer, revised: boolean): void {
  const top = 34;
  drawMark(page, page.left, top);
  page.text('TARNFIELD', page.left + 34, top + 1, page.style('bold', 17, PINE, 18));
  page.text('Commercial Insurance', page.left + 34, top + 19, page.style('regular', 9, MUTED, 12));
  const right = { align: 'right', width: page.width } as const;
  page.text('Commercial Insurance Application', page.left, top, page.style('bold', 13, INK, 17), right);
  page.text(revised ? 'Property and general liability. Revised application' : 'Property and general liability', page.left, top + 17, page.style('regular', 9, MUTED, 12), right);
  page.rule(top + 38, PINE, 1.6);
  page.y = top + 47;
}

function drawRunningHead(page: Composer, insured: string): void {
  const style = page.style('regular', 8, MUTED, 11);
  page.opposite('Tarnfield Commercial Insurance Application', insured, 32, style);
  page.rule(46, PINE, 1);
  page.y = 48;
}

/** A hill and its reflection in a tarn. */
function drawMark(page: Composer, x: number, top: number): void {
  page.shape([[x, top + 14], [x + 9, top + 2], [x + 14, top + 8], [x + 18, top + 4], [x + 26, top + 14]], PINE);
  page.shape([[x, top + 16.5], [x + 26, top + 16.5], [x + 18, top + 26], [x + 14, top + 22], [x + 9, top + 28.5]], LAKE);
}
