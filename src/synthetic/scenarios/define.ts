/** Completes a hand-written scenario with the facts its application states. */
import type { Scenario, ScenarioExpectation } from '../types';

type Facts = ScenarioExpectation['facts'];

export interface ScenarioDraft extends Omit<Scenario, 'expected'> {
  /** `facts` only needs what the application does not state, such as class-specific answers. */
  expected: Omit<ScenarioExpectation, 'facts'> & { facts?: Facts };
}

export function defineScenario(draft: ScenarioDraft): Scenario {
  return { ...draft, expected: { ...draft.expected, facts: { ...factsOnApplication(draft), ...draft.expected.facts } } };
}

/** What a careful reader would copy from the form, misprints included. Fields left blank are expected to stay unknown. */
function factsOnApplication({ application, insured, broker, coverage, locations }: ScenarioDraft): Facts {
  if (!application) return {};
  const facts: Facts = {
    named_insured: application.printedInsuredName ?? insured.legalName,
    entity_type: insured.entity,
    year_established: insured.yearEstablished,
    naics: insured.naics,
    annual_revenue: insured.revenue,
    annual_payroll: insured.payroll,
    employees: insured.employees,
    broker_company: broker.company,
    broker_contact: broker.contact,
    broker_email: broker.email,
    effective_date: coverage.effective,
    expiration_date: coverage.expiration,
    property_valuation: coverage.valuation,
    property_deductible: coverage.deductible,
    gl_each_occurrence: coverage.glOccurrence,
    gl_general_aggregate: coverage.glAggregate,
    current_carrier: coverage.currentCarrier,
    declared_tiv: application.printedTiv ?? locations.reduce((sum, l) => sum + l.building + l.contents + l.businessIncome, 0),
    declared_location_count: application.printedLocationCount ?? locations.length,
    application_signed_date: application.signedDate,
  };
  for (const key of application.blank ?? []) facts[key] = null;
  return facts;
}
