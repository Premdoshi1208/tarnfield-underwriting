/** Layout 2: a brokerage's own form. Two columns of boxed fields with a small label above each value. */
import type { RGB } from 'pdf-lib';
import type { FactKey } from '../../../shared/domain';
import { drawBand } from '../pdf/band';
import type { BandCell } from '../pdf/band';
import { hex, houseColor, INK, MUTED, PEN, tint, WHITE } from '../pdf/colors';
import { Composer } from '../pdf/composer';
import type { HazardKey } from './answers';
import type { ApplicationForm } from './index';

const BOX_BORDER = hex('#9AA6AD');

const HAZARD_LABEL: Record<HazardKey, string> = {
  refrigeration_protection: 'Refrigeration safeguards',
  insulated_panels: 'Insulated panel construction and rating',
  dust_collection: 'Dust control',
  liquor_receipts_percent: 'Liquor receipts (% of total)',
  swimming_pools: 'Pools and spas on premises',
  products_critical_use: 'Critical-use products (aviation, implants, braking, steering)',
  water_damage_remediation: 'Water damage remediation',
};

type Box = readonly [label: string, value: string];

export async function renderAgencyForm({ answers, date, revised }: ApplicationForm, brokerage: string): Promise<Uint8Array> {
  const { field } = answers;
  const accent = houseColor(brokerage);
  const page = await Composer.create({
    title: 'Commercial insurance application',
    author: brokerage,
    date,
    typeface: 'sans',
    margins: { left: 40, right: 40 },
    footer: brokerage,
    header: (target, pageNumber) => (pageNumber === 1
      ? drawLetterhead(target, { brokerage, city: answers.brokerCity, accent, revised })
      : drawRunningHead(target, brokerage, accent)),
  });

  const heading = (title: string) => {
    page.reserve(70);
    page.y += 10;
    page.text(title, page.left, page.y, page.style('bold', 10, accent, 14));
    page.y += 16;
  };
  const get = (label: string, key: FactKey): Box => [label, field[key]];
  const boxes = (...fields: Box[]) => {
    const label = page.style('regular', 6.8, MUTED, 9);
    const value = page.style('regular', 9.8, INK, 13);
    drawBand(page, fields.map(([name, text]): BandCell => ({ width: page.width / fields.length, text, style: value, caption: { text: name, style: label } })), {
      border: BOX_BORDER, paddingX: 6, paddingY: 3.5,
    });
  };

  heading('Applicant information');
  boxes(get('First named insured', 'named_insured'), get('Form of business', 'entity_type'));
  boxes(get('Mailing address', 'mailing_address'));
  boxes(['Nature of business', answers.industry], get('NAICS', 'naics'));
  boxes(get('In business since', 'year_established'), get('Insured contact', 'insured_contact'));

  heading('Policy term and limits');
  boxes(get('Policy term from', 'effective_date'), get('Policy term to', 'expiration_date'));
  boxes(get('Coverage parts', 'coverage_lines'), get('Incumbent carrier', 'current_carrier'));
  boxes(get('Loss settlement basis', 'property_valuation'), get('Deductible, property', 'property_deductible'));
  boxes(get('Liability limit per occurrence', 'gl_each_occurrence'), get('Liability aggregate limit', 'gl_general_aggregate'));

  heading('Operations');
  boxes(get('What the business does', 'business_description'));
  boxes(get('Gross annual sales', 'annual_revenue'), get('Annual remuneration', 'annual_payroll'), get('Headcount', 'employees'));

  heading('Premises');
  boxes(get('No. of premises', 'declared_location_count'), get('Total insurable values (buildings, contents, business income)', 'declared_tiv'));
  boxes(get('Fire sprinklers', 'declared_sprinklers'));
  boxes(get('Alarm system', 'declared_alarm'));

  if (answers.hazards.length > 0) {
    heading('Additional underwriting information');
    for (const { key, answer } of answers.hazards) boxes([HAZARD_LABEL[key], answer]);
  }

  heading('Loss experience');
  boxes(get('Losses, prior 5 years', 'declared_losses'), get('Unresolved claims', 'declared_open_claims'));

  heading('Submitting brokerage');
  boxes(get('Agency', 'broker_company'), ['Office', answers.brokerCity]);
  boxes(get('Account executive', 'broker_contact'), get('E-mail', 'broker_email'));

  heading('Signature');
  page.reserve(80);
  page.paragraph('I have read this application and the information in it is correct to the best of my knowledge.', page.style('italic', 8.5, MUTED, 12), { after: 4 });
  const caption = page.style('regular', 6.8, MUTED, 9);
  drawBand(page, [
    { width: page.width * 0.42, text: answers.signed ? answers.signer : '', style: page.style('signature', 16, PEN, 22), caption: { text: 'Signature of applicant', style: caption } },
    { width: page.width * 0.33, text: answers.signer, style: page.style('regular', 9.8, INK, 22), caption: { text: 'Name (print)', style: caption } },
    { width: page.width * 0.25, text: field.application_signed_date, style: page.style('regular', 9.8, INK, 22), caption: { text: 'Date', style: caption } },
  ], { border: BOX_BORDER, paddingX: 6, paddingY: 3.5 });
  return page.finish();
}

interface Letterhead { brokerage: string; city: string; accent: RGB; revised: boolean }

function drawLetterhead(page: Composer, { brokerage, city, accent, revised }: Letterhead): void {
  page.rect(0, 0, page.right + 40, 62, { fill: accent });
  page.opposite(brokerage, revised ? 'Revised commercial application' : 'Commercial application', 17, page.style('bold', 18, WHITE, 22), page.style('bold', 11, WHITE, 22));
  page.opposite(city, 'Property and general liability', 38, page.style('regular', 9, tint(accent, 0.75), 12));
  page.y = 66;
}

function drawRunningHead(page: Composer, brokerage: string, accent: RGB): void {
  page.rect(0, 0, page.right + 40, 8, { fill: accent });
  page.opposite(brokerage, 'Commercial application', 22, page.style('bold', 9, accent, 12), page.style('regular', 9, MUTED, 12));
  page.y = 36;
}
