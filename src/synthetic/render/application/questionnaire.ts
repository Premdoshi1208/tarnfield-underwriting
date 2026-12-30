/** Layout 3: a narrative questionnaire. Numbered questions with the answers written underneath. */
import type { FactKey } from '../../../shared/domain';
import { plural } from '../../../shared/format';
import { INK, MUTED, PEN } from '../pdf/colors';
import { Composer } from '../pdf/composer';
import type { ApplicationAnswers, HazardKey } from './answers';
import type { ApplicationForm } from './index';

const INDENT = 17;

/** Heading, two lines of text, the signature line and the printed name. They stay on one page. */
const DECLARATION_HEIGHT = 114;

type Question = readonly [question: string, answer: string];

const HAZARD_QUESTION: Record<HazardKey, string> = {
  refrigeration_protection: 'How is the refrigeration system protected? Describe leak detection, shut-off and maintenance.',
  insulated_panels: 'Do any buildings use insulated panels? If so, what is the core and how is it fire rated?',
  dust_collection: 'How is wood dust collected, and how often is the system cleaned?',
  liquor_receipts_percent: 'What share of your receipts comes from alcohol?',
  swimming_pools: 'Are there swimming pools or spas, and how are they supervised?',
  products_critical_use: 'Are any of your products used in aircraft, medical implants, or vehicle braking or steering?',
  water_damage_remediation: 'If you have had water damage, what was repaired and is leak detection in place?',
};

export async function renderQuestionnaire({ answers, date, revised }: ApplicationForm): Promise<Uint8Array> {
  const page = await Composer.create({
    title: 'Commercial insurance questionnaire',
    author: answers.field.broker_company,
    date,
    typeface: 'serif',
    margins: { left: 64, right: 64, top: 48, bottom: 48 },
    footer: 'Commercial insurance questionnaire',
    header: (target, pageNumber) => (pageNumber === 1 ? drawTitle(target, revised) : drawRunningHead(target, answers.field.named_insured)),
  });

  let number = 0;
  for (const part of parts(answers)) {
    page.reserve(70);
    page.y += 6;
    page.text(part.title, page.left, page.y, page.style('italic', 12.5, MUTED, 16));
    page.y += 18;
    for (const [question, answer] of part.questions) {
      number += 1;
      drawQuestion(page, `${number}. ${question}`, answer);
    }
  }
  drawDeclaration(page, answers);
  return page.finish();
}

function parts(answers: ApplicationAnswers): Array<{ title: string; questions: Question[] }> {
  const { field } = answers;
  const ask = (question: string, key: FactKey, phrase: (value: string) => string = (value) => value): Question =>
    [question, field[key] && phrase(field[key])];
  const sections: Array<{ title: string; questions: Question[] }> = [
    {
      title: 'Part A. About the business',
      questions: [
        ask('What is the full legal name of the business to be insured?', 'named_insured'),
        ask('How is the business organized?', 'entity_type'),
        ask('What is the mailing address?', 'mailing_address'),
        ask('When was the business established?', 'year_established', (year) => `The business has operated since ${year}.`),
        ask('Who should we contact with questions?', 'insured_contact'),
      ],
    },
    {
      title: 'Part B. What the business does',
      questions: [
        ask('Please describe your operations, products and customers.', 'business_description'),
        ask('Which industry code (NAICS) applies?', 'naics', (code) => `${code}, ${answers.industry}`),
        ask('What were your sales over the last twelve months?', 'annual_revenue', (amount) => `Our annual revenue is ${amount}.`),
        ask('What is your total annual payroll?', 'annual_payroll', (amount) => `We pay ${amount} a year in wages and salaries.`),
        ask('How many people do you employ?', 'employees', (count) => `We have ${count} employees, counting full and part time.`),
      ],
    },
    {
      title: 'Part C. The insurance you are asking for',
      questions: [
        ask('Which types of coverage should be quoted?', 'coverage_lines'),
        ask('When should coverage begin?', 'effective_date'),
        ask('When should the policy end?', 'expiration_date'),
        ask('On what basis should property be valued after a loss?', 'property_valuation'),
        ask('What deductible do you want on property claims?', 'property_deductible', (amount) => `${amount} for each claim`),
        ask('How much liability coverage do you need for any one occurrence?', 'gl_each_occurrence'),
        ask('And in total for the policy year (general aggregate)?', 'gl_general_aggregate'),
        ask('Which insurer covers you now?', 'current_carrier', (carrier) => `We are currently insured with ${carrier}.`),
      ],
    },
    {
      title: 'Part D. Your premises',
      questions: [
        ask('How many locations should the policy cover?', 'declared_location_count', (count) => plural(Number(count), 'location')),
        ask('What are the buildings, contents and business income worth in total?', 'declared_tiv', (amount) => `The total insured value across all premises is ${amount}.`),
        ask('Which buildings have automatic sprinklers?', 'declared_sprinklers'),
        ask('What fire and burglar alarms are installed?', 'declared_alarm'),
      ],
    },
    {
      title: 'Part E. Questions for your type of business',
      questions: answers.hazards.map(({ key, answer }): Question => [HAZARD_QUESTION[key], answer]),
    },
    {
      title: 'Part F. Past losses',
      questions: [
        ask('Have you had any losses or claims in the past five years?', 'declared_losses'),
        ask('Are any claims still open?', 'declared_open_claims'),
      ],
    },
    {
      title: 'Part G. Your broker',
      questions: [
        ask('Which brokerage represents you?', 'broker_company', (company) => `${company}, ${answers.brokerCity}`),
        ask('Who is your contact there?', 'broker_contact'),
        ask('What is their email address?', 'broker_email'),
      ],
    },
  ];
  return sections.filter((section) => section.questions.length > 0);
}

/** An unanswered question is followed by the empty line the applicant skipped. */
function drawQuestion(page: Composer, question: string, answer: string): void {
  const questionStyle = page.style('bold', 9.8, INK, 12.5);
  const answerStyle = page.style('regular', 10.3, INK, 13);
  const questionHeight = page.wrap(question, questionStyle, page.width).length * questionStyle.leading;
  page.reserve(questionHeight + answerStyle.leading * 2);
  page.paragraph(question, questionStyle);
  if (answer) {
    page.paragraph(answer, answerStyle, { x: page.left + INDENT, after: 5 });
  } else {
    page.line(page.left + INDENT, page.y + 14, page.right, page.y + 14, MUTED, 0.5);
    page.y += 20;
  }
}

function drawDeclaration(page: Composer, answers: ApplicationAnswers): void {
  page.reserve(DECLARATION_HEIGHT);
  page.y += 6;
  page.text('Declaration', page.left, page.y, page.style('italic', 12.5, MUTED, 16));
  page.y += 18;
  page.paragraph('I confirm that these answers are complete and accurate to the best of my knowledge and that I am authorized to sign for the business.', page.style('regular', 10.3, INK, 13), { after: 10 });

  const column = (page.width - 24) / 2;
  const ruled = [
    { label: 'Signature', value: answers.signed ? answers.signer : '', style: page.style('signature', 16, PEN, 20) },
    { label: 'Date signed', value: answers.field.application_signed_date, style: page.style('regular', 10.5, INK, 20) },
  ];
  ruled.forEach(({ label, value, style }, index) => {
    const x = page.left + index * (column + 24);
    page.text(value, x + 2, page.y, style);
    page.line(x, page.y + 21, x + column, page.y + 21, INK, 0.6);
    page.text(label, x, page.y + 23, page.style('regular', 8.5, MUTED, 12));
  });
  page.text(`Name of the person signing: ${answers.signer}`, page.left, page.y + 40, page.style('regular', 9.5, INK, 13));
  page.y += 54;
}

function drawTitle(page: Composer, revised: boolean): void {
  page.text('Commercial Insurance Questionnaire', page.left, 46, page.style('bold', 20, INK, 24));
  page.text(revised ? 'Property and general liability. Revised version' : 'Property and general liability', page.left, 71, page.style('italic', 11, MUTED, 15));
  page.rule(91, INK, 1.2);
  page.rule(94, INK, 0.4);
  page.y = 102;
  page.paragraph('Answer every question in your own words. Your broker will send this questionnaire to the insurer together with your list of locations and your loss history.', page.style('regular', 9.5, MUTED, 12.5));
}

function drawRunningHead(page: Composer, insured: string): void {
  page.opposite('Commercial Insurance Questionnaire', insured, 34, page.style('italic', 9, MUTED, 12));
  page.rule(49, MUTED, 0.4);
  page.y = 54;
}
