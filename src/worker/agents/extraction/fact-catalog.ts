/** Every fact the agents look for: what it is called, what kind of value it has and what is printed next to it on forms. */
import type { FactGroup, FactKey, FactValueType } from '../../../shared/domain';

export interface FactDefinition {
  label: string;
  group: FactGroup;
  valueType: FactValueType;
  /** Labels that forms print next to the value, most specific first. They show where to read and which of several equal values is meant. */
  printedAs: string[];
}

export const FACTS: Record<FactKey, FactDefinition> = {
  named_insured: { label: 'Named insured', group: 'insured', valueType: 'text', printedAs: ['named insured', 'legal name', 'applicant name', 'insured name'] },
  mailing_address: { label: 'Mailing address', group: 'insured', valueType: 'text', printedAs: ['mailing address'] },
  entity_type: { label: 'Legal entity', group: 'insured', valueType: 'text', printedAs: ['legal entity', 'form of business', 'business organized', 'entity type'] },
  year_established: { label: 'Year established', group: 'insured', valueType: 'count', printedAs: ['year established', 'in business since', 'business established', 'operated since', 'established'] },
  business_description: { label: 'Description of operations', group: 'insured', valueType: 'text', printedAs: ['description of operations', 'what the business does', 'describe your operations', 'nature of business'] },
  naics: { label: 'NAICS code', group: 'insured', valueType: 'text', printedAs: ['naics'] },
  annual_revenue: { label: 'Annual revenue', group: 'insured', valueType: 'money', printedAs: ['annual revenue', 'gross annual sales', 'your sales', 'annual sales', 'revenue'] },
  annual_payroll: { label: 'Annual payroll', group: 'insured', valueType: 'money', printedAs: ['annual payroll', 'annual remuneration', 'payroll', 'wages'] },
  employees: { label: 'Employees', group: 'insured', valueType: 'count', printedAs: ['number of employees', 'headcount', 'do you employ', 'employees'] },
  insured_contact: { label: 'Insured contact', group: 'insured', valueType: 'text', printedAs: ['contact name', 'insured contact', 'contact with questions'] },
  broker_company: { label: 'Brokerage', group: 'broker', valueType: 'text', printedAs: ['brokerage', 'agency'] },
  broker_contact: { label: 'Broker contact', group: 'broker', valueType: 'text', printedAs: ['producer contact', 'account executive', 'your contact there'] },
  broker_email: { label: 'Broker email', group: 'broker', valueType: 'text', printedAs: ['email', 'e-mail'] },
  coverage_lines: { label: 'Coverage requested', group: 'coverage', valueType: 'text', printedAs: ['lines of coverage', 'coverage parts', 'types of coverage'] },
  effective_date: { label: 'Effective date', group: 'coverage', valueType: 'date', printedAs: ['effective date', 'policy term from', 'coverage begin', 'inception'] },
  expiration_date: { label: 'Expiration date', group: 'coverage', valueType: 'date', printedAs: ['expiration date', 'policy term to', 'policy end'] },
  property_valuation: { label: 'Property valuation', group: 'coverage', valueType: 'text', printedAs: ['property valuation', 'loss settlement basis', 'valued after a loss'] },
  property_deductible: { label: 'Property deductible', group: 'coverage', valueType: 'money', printedAs: ['property deductible', 'deductible, property', 'deductible'] },
  gl_each_occurrence: { label: 'Liability limit, each occurrence', group: 'coverage', valueType: 'money', printedAs: ['each occurrence', 'per occurrence', 'any one occurrence'] },
  gl_general_aggregate: { label: 'Liability limit, general aggregate', group: 'coverage', valueType: 'money', printedAs: ['general aggregate', 'aggregate limit', 'aggregate'] },
  current_carrier: { label: 'Current carrier', group: 'coverage', valueType: 'text', printedAs: ['current carrier', 'incumbent carrier', 'insurer covers you', 'currently insured'] },
  declared_tiv: { label: 'Declared total insured value', group: 'exposure', valueType: 'money', printedAs: ['total insured value', 'total insurable values', 'worth in total'] },
  declared_location_count: { label: 'Declared number of locations', group: 'exposure', valueType: 'count', printedAs: ['number of locations', 'no. of premises', 'how many locations'] },
  declared_sprinklers: { label: 'Declared sprinkler protection', group: 'exposure', valueType: 'text', printedAs: ['automatic sprinklers', 'fire sprinklers'] },
  declared_alarm: { label: 'Declared alarm systems', group: 'exposure', valueType: 'text', printedAs: ['burglar and fire alarm', 'alarm system', 'burglar alarms'] },
  declared_losses: { label: 'Declared losses, last five years', group: 'losses', valueType: 'text', printedAs: ['losses in the last five years', 'losses, prior 5 years', 'losses or claims'] },
  declared_open_claims: { label: 'Declared open claims', group: 'losses', valueType: 'text', printedAs: ['claims open', 'unresolved claims', 'claims still open'] },
  application_signed_date: { label: 'Application signed', group: 'coverage', valueType: 'date', printedAs: ['date signed', 'signature of applicant', 'date'] },
  refrigeration_protection: { label: 'Refrigeration protection', group: 'hazards', valueType: 'text', printedAs: ['leak detection', 'automatic shut-off', 'maintenance contract', 'refrigeration'] },
  insulated_panels: { label: 'Insulated panels', group: 'hazards', valueType: 'text', printedAs: ['insulated panels', 'insulated metal panels', 'panels'] },
  dust_collection: { label: 'Dust collection', group: 'hazards', valueType: 'text', printedAs: ['dust collection', 'dust control', 'spark detection'] },
  liquor_receipts_percent: { label: 'Liquor receipts', group: 'hazards', valueType: 'percent', printedAs: ['liquor receipts', 'alcohol', 'liquor'] },
  swimming_pools: { label: 'Swimming pools', group: 'hazards', valueType: 'text', printedAs: ['pools', 'swimming pool'] },
  products_critical_use: { label: 'Products in critical uses', group: 'hazards', valueType: 'text', printedAs: ['critical use', 'aircraft', 'medical implants', 'braking'] },
  water_damage_remediation: { label: 'Repairs after water damage', group: 'hazards', valueType: 'text', printedAs: ['after water damage', 'leak detection', 'water damage'] },
};
