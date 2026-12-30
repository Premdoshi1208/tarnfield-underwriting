/** What the extraction model is asked about an application, in groups small enough for one answer. */
import type { FactKey } from '../../../shared/domain';
import type { ExtractField } from '../../contracts';
import { FACTS } from './fact-catalog';

export interface FieldGroup {
  id: string;
  /** For people who follow the run. */
  title: string;
  instructions: string;
  /** Answer names, chosen for the model, and the facts they become. At most eight, because longer answers are cut off. */
  properties: Record<string, FactKey>;
}

const COPY = 'Copy each value exactly as printed, and use null for one that is not given.';

export const APPLICATION_GROUPS: FieldGroup[] = [
  {
    id: 'insured',
    title: 'insured',
    instructions: `The business applying for insurance. named_insured: full legal name. mailing_address: on one line. entity_type: legal form, such as Corporation. year_established: the year. naics_code: the digits. contact: the applicant's own contact person, with title. ${COPY}`,
    properties: { named_insured: 'named_insured', mailing_address: 'mailing_address', entity_type: 'entity_type', year_established: 'year_established', naics_code: 'naics', contact: 'insured_contact' },
  },
  {
    id: 'operations',
    title: 'operations and broker',
    instructions: `What the business does, its size, and its broker. operations: the full description of operations, all lines. annual_revenue and annual_payroll: the amounts. employees: the number. brokerage: company name without its town. broker_contact: person at the brokerage. broker_email: address. ${COPY}`,
    properties: { operations: 'business_description', annual_revenue: 'annual_revenue', annual_payroll: 'annual_payroll', employees: 'employees', brokerage: 'broker_company', broker_contact: 'broker_contact', broker_email: 'broker_email' },
  },
  {
    id: 'coverage',
    title: 'coverage requested',
    instructions: `The insurance requested. coverage_lines: all types of coverage. effective_date and expiration_date: when the policy starts and ends. property_valuation: basis, such as Replacement cost. property_deductible: dollar amount of the property deductible. each_occurrence: liability limit per occurrence in dollars. general_aggregate: liability aggregate limit in dollars. current_carrier: the insurer today. ${COPY}`,
    properties: {
      coverage_lines: 'coverage_lines', effective_date: 'effective_date', expiration_date: 'expiration_date', property_valuation: 'property_valuation', property_deductible: 'property_deductible',
      each_occurrence: 'gl_each_occurrence', general_aggregate: 'gl_general_aggregate', current_carrier: 'current_carrier',
    },
  },
  {
    id: 'premises',
    title: 'premises, losses and signature',
    instructions: `Premises, past losses and signature. locations: how many. total_insured_value: the amount for all premises together. sprinklers and alarms: the full answers. losses_five_years and open_claims: the full answers. date_signed: the date next to the applicant's signature. ${COPY}`,
    properties: {
      locations: 'declared_location_count', total_insured_value: 'declared_tiv', sprinklers: 'declared_sprinklers', alarms: 'declared_alarm',
      losses_five_years: 'declared_losses', open_claims: 'declared_open_claims', date_signed: 'application_signed_date',
    },
  },
];

const NUMERIC: ReadonlySet<string> = new Set(['money', 'count', 'percent']);

/** Asked for a number, the model cannot answer with the label next to it. */
export const fieldFor = ({ instructions, properties }: Pick<FieldGroup, 'instructions' | 'properties'>): ExtractField => ({
  type: 'object',
  instructions,
  properties: Object.fromEntries(Object.entries(properties).map(([name, key]) => [name, { type: NUMERIC.has(FACTS[key].valueType) ? 'number' : 'text' }])),
});
