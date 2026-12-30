/** Letters, certificates and reports that brokers attach as evidence. */
import type { RGB } from 'pdf-lib';
import { formatDate } from '../../shared/format';
import type { Scenario, ScenarioSupporting, SupportingKind } from '../types';
import { drawBand } from './pdf/band';
import { HAIRLINE, houseColor, INK, MUTED, tint } from './pdf/colors';
import { Composer } from './pdf/composer';
import type { TextStyle } from './pdf/composer';
import { addressLine } from './values';

type Look = 'certificate' | 'letter' | 'report';

const LOOK: Record<SupportingKind, Look> = {
  protection_certificate: 'certificate',
  refrigeration_certificate: 'certificate',
  risk_control_letter: 'letter',
  claim_status_letter: 'letter',
  broker_of_record_letter: 'letter',
  operations_supplement: 'report',
  dust_collection_report: 'report',
  valuation_memo: 'report',
};

export function renderSupporting(insured: Scenario['insured'], document: ScenarioSupporting): Promise<Uint8Array> {
  switch (LOOK[document.kind]) {
    case 'certificate': return renderCertificate(insured, document);
    case 'letter': return renderLetter(insured, document);
    case 'report': return renderReport(insured, document);
  }
}

async function renderCertificate(insured: Scenario['insured'], document: ScenarioSupporting): Promise<Uint8Array> {
  const accent = houseColor(document.issuer);
  const page = await Composer.create({
    title: document.title,
    author: document.issuer,
    date: document.date,
    typeface: 'serif',
    margins: { left: 72, right: 72, top: 64, bottom: 78 },
    footerRule: false,
    header: (target, pageNumber) => {
      target.rect(30, 28, 552, 696, { border: accent, borderWidth: 1.8 });
      target.rect(35, 33, 542, 686, { border: accent, borderWidth: 0.5 });
      if (pageNumber > 1) return;
      const centered = { align: 'center', width: target.width } as const;
      target.text(document.issuer, target.left, 58, target.style('bold', 13, accent, 18), centered);
      target.y = 90;
      target.paragraph(document.title, target.style('bold', 23, INK, 28), { align: 'center', after: 6 });
      target.paragraph(`Issued ${formatDate(document.date)}`, target.style('italic', 11, MUTED, 15), { align: 'center', after: 10 });
      target.line(target.left + 170, target.y, target.right - 170, target.y, accent, 1);
      target.y += 16;
      target.paragraph('Issued for', target.style('italic', 10.5, MUTED, 14), { align: 'center' });
      target.paragraph(insured.legalName, target.style('bold', 14, INK, 19), { align: 'center' });
      target.paragraph(addressLine(insured), target.style('regular', 10.5, INK, 14), { align: 'center', after: 16 });
    },
  });
  drawBlocks(page, document, accent, page.style('regular', 11, INK, 15.5));
  page.y += 10;
  page.paragraph(`Issued by ${document.issuer} on ${formatDate(document.date)}.`, page.style('italic', 10.5, MUTED, 14), { align: 'center' });
  return page.finish();
}

async function renderLetter(insured: Scenario['insured'], document: ScenarioSupporting): Promise<Uint8Array> {
  const accent = houseColor(document.issuer);
  const page = await Composer.create({
    title: document.title,
    author: document.issuer,
    date: document.date,
    typeface: 'serif',
    margins: { left: 72, right: 72, top: 60, bottom: 60 },
    header: (target, pageNumber) => {
      if (pageNumber > 1) {
        target.text(`${document.issuer}, ${formatDate(document.date)}`, target.left, 36, target.style('italic', 9, MUTED, 12));
        return;
      }
      target.text(document.issuer, target.left, 42, target.style('bold', 17, accent, 22));
      target.rule(70, accent, 1.2);
      target.y = 92;
    },
  });
  const body = page.style('regular', 11, INK, 15.5);
  page.paragraph(formatDate(document.date), body, { after: 14 });
  page.paragraph(`Re: ${document.title}`, page.style('bold', 11.5, INK, 16));
  page.paragraph(`${insured.legalName}, ${addressLine(insured)}`, body, { after: 14 });
  drawBlocks(page, document, accent, body);
  page.y += 8;
  page.paragraph(document.issuer, page.style('bold', 11, INK, 15.5));
  return page.finish();
}

async function renderReport(insured: Scenario['insured'], document: ScenarioSupporting): Promise<Uint8Array> {
  const accent = houseColor(document.issuer);
  const page = await Composer.create({
    title: document.title,
    author: document.issuer,
    date: document.date,
    typeface: 'sans',
    margins: { left: 54, right: 54, top: 50 },
    footer: document.issuer,
    header: (target, pageNumber) => {
      target.rect(0, 0, 14, 792, { fill: accent });
      if (pageNumber > 1) {
        target.text(document.title, target.left, 30, target.style('regular', 8.5, MUTED, 12));
        return;
      }
      target.text(document.issuer, target.left, 36, target.style('bold', 10, accent, 14));
      target.y = 56;
      target.paragraph(document.title, target.style('bold', 18, INK, 23), { after: 10 });
    },
  });
  const caption = page.style('regular', 7.5, MUTED, 10);
  const value = page.style('bold', 9.5, INK, 13);
  const fill = tint(accent, 0.92);
  drawBand(page, [
    { width: page.width * 0.7, text: insured.legalName, style: value, fill, caption: { text: 'Insured', style: caption } },
    { width: page.width * 0.3, text: formatDate(document.date), style: value, fill, caption: { text: 'Date', style: caption } },
  ], { paddingX: 8, paddingY: 6 });
  page.y += 16;
  drawBlocks(page, document, accent, page.style('regular', 10, INK, 14.5));
  return page.finish();
}

function drawBlocks(page: Composer, { blocks }: ScenarioSupporting, accent: RGB, body: TextStyle): void {
  for (const block of blocks) {
    switch (block.type) {
      case 'heading':
        page.reserve(56);
        page.y += 6;
        page.paragraph(block.text, { ...body, font: page.style('bold', body.size).font, color: accent, size: body.size + 1.5 }, { after: 4 });
        break;
      case 'paragraph':
        page.paragraph(block.text, body, { after: 9 });
        break;
      case 'fields':
        for (const [label, text] of block.rows) {
          drawBand(page, [
            { width: page.width * 0.32, text: label, style: { ...body, color: MUTED } },
            { width: page.width * 0.04, text: '', style: body },
            { width: page.width * 0.64, text, style: body },
          ], { paddingX: 0, paddingY: 3.5, underline: HAIRLINE });
        }
        page.y += 12;
        break;
    }
  }
}
